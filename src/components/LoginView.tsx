import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  MessageCircle,
  RefreshCw,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { BrandLogo } from './BrandLogo';
import { buildUnregisteredWaMessage, supportWaLink } from '../lib/format';

interface LoginViewProps {
  loading: boolean;
  error: string | null;
  unregisteredEmail?: string | null;
  supportPhone?: string;
  onLogin: (emailHint?: string) => void;
}

type AuthTab = 'otp' | 'google';

export function LoginView({
  loading,
  error,
  unregisteredEmail,
  supportPhone,
  onLogin,
}: LoginViewProps) {
  const { isInAppBrowser } = usePWAInstall();
  const [tab, setTab] = useState<AuthTab>('otp');
  const [emailInput, setEmailInput] = useState(unregisteredEmail || '');
  const [inputError, setInputError] = useState<string | null>(null);

  // Email OTP state
  const [otpStatus, setOtpStatus] = useState<'checking' | 'ready' | 'unconfigured'>('checking');
  const [otpSentEmail, setOtpSentEmail] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpMessage, setOtpMessage] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/otp/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        if (data?.configured) {
          setOtpStatus('ready');
        } else {
          setOtpStatus('unconfigured');
        }
      })
      .catch(() => {
        if (active) setOtpStatus('unconfigured');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = window.setInterval(() => {
      setCooldownSec((s) => (s > 1 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldownSec]);

  const validateEmail = (raw: string): string | null => {
    const cleaned = raw.trim().toLowerCase();
    if (!cleaned || !/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(cleaned)) {
      return 'Masukkan alamat email yang valid (contoh: nama@gmail.com).';
    }
    return null;
  };

  const handleGoogleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = emailInput.trim().toLowerCase();
    if (cleaned && !/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(cleaned)) {
      setInputError('Format email tidak valid (contoh: nama@gmail.com), atau kosongkan untuk langsung memilih akun Google.');
      return;
    }
    setInputError(null);
    onLogin(cleaned || undefined);
  };

  const handleRequestOtp = async (e?: FormEvent) => {
    e?.preventDefault();
    const cleaned = emailInput.trim().toLowerCase();
    const err = validateEmail(cleaned);
    if (err) {
      setOtpError(err);
      return;
    }
    setOtpBusy(true);
    setOtpError(null);
    setOtpMessage(null);
    setVerifiedEmail(null);
    try {
      const resp = await fetch('/api/otp/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleaned }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        if (data?.error === 'MAIL_NOT_CONFIGURED') {
          setOtpStatus('unconfigured');
        }
        if (typeof data?.retryAfterSec === 'number') {
          setCooldownSec(data.retryAfterSec);
        }
        setOtpError(data?.message || 'Gagal mengirim kode OTP. Silakan coba lagi.');
        return;
      }
      setOtpSentEmail(cleaned);
      setOtpCode('');
      setCooldownSec(Number(data?.cooldownSec || 60));
      setOtpMessage(data?.message || `Kode OTP 6 digit telah dikirim ke ${cleaned}.`);
    } catch {
      setOtpError('Tidak dapat terhubung ke server OTP. Gunakan Masuk dengan Google untuk sementara.');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    const targetEmail = otpSentEmail || emailInput.trim().toLowerCase();
    const cleanCode = otpCode.replace(/[^0-9]/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setOtpError('Masukkan 6 digit kode OTP dari email Anda.');
      return;
    }
    setOtpBusy(true);
    setOtpError(null);
    setOtpMessage(null);
    try {
      const resp = await fetch('/api/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail, code: cleanCode }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.verified) {
        setOtpError(data?.message || 'Kode OTP tidak valid atau sudah kedaluwarsa.');
        return;
      }
      setVerifiedEmail(targetEmail);
      setOtpMessage('Email terverifikasi via OTP! Melanjutkan proses penautan akun Google...');
      // Immediately complete verified Firebase session using the verified email hint
      onLogin(targetEmail);
    } catch {
      setOtpError('Gagal memverifikasi kode OTP. Coba lagi.');
    } finally {
      setOtpBusy(false);
    }
  };

  const waHref = supportWaLink(
    supportPhone,
    buildUnregisteredWaMessage(unregisteredEmail || emailInput.trim().toLowerCase() || undefined)
  );

  return (
    <div className="min-h-dvh bg-slate-50 flex flex-col items-center justify-center p-5 sm:p-8">
      <main className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col items-center text-center mb-5">
          <BrandLogo variant="hero" />
          <p className="text-xs text-slate-500 mt-3 leading-relaxed">
            Masuk dengan <strong>kode OTP email</strong> atau akun <strong>Google</strong> yang sudah didaftarkan oleh Admin / PIC / Agen.
          </p>
        </div>

        {/* Auth Method Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl mb-5">
          <button
            type="button"
            onClick={() => setTab('otp')}
            className={`py-2 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
              tab === 'otp' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            Kode OTP Email
          </button>
          <button
            type="button"
            onClick={() => setTab('google')}
            className={`py-2 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
              tab === 'google' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            Akun Google
          </button>
        </div>

        {isInAppBrowser && (
          <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2 leading-relaxed">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              Untuk pengalaman masuk paling lancar, buka aplikasi melalui <strong>Chrome</strong> atau <strong>Safari</strong>.
            </span>
          </div>
        )}

        {(error || unregisteredEmail) && (
          <div
            role="alert"
            className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-2.5 leading-relaxed"
          >
            <p className="font-medium">
              {error ||
                `Email ${unregisteredEmail} belum terdaftar. Silakan hubungi Admin atau PIC / Agen untuk pendaftaran akun.`}
            </p>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Hubungi Admin / PIC / Agen via WhatsApp
            </a>
          </div>
        )}

        {tab === 'otp' ? (
          <div className="space-y-3.5">
            {otpStatus === 'unconfigured' && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2 leading-relaxed">
                <p>
                  Pengiriman email OTP server belum diaktifkan oleh pemilik aplikasi. Sementara itu, silakan langsung masuk menggunakan akun Google.
                </p>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => onLogin(emailInput.trim().toLowerCase() || undefined)}
                  className="w-full py-2 px-3 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 disabled:opacity-60"
                >
                  Lanjut Masuk dengan Google
                </button>
              </div>
            )}

            {otpError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {otpError}
              </div>
            )}

            {otpMessage && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{otpMessage}</span>
              </div>
            )}

            {verifiedEmail ? (
              <div className="space-y-3">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => onLogin(verifiedEmail)}
                  className="w-full min-h-12 flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 disabled:opacity-60"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  {loading ? 'Menautkan Akun...' : `Selesaikan Masuk (${verifiedEmail})`}
                </button>
                <p className="text-[11px] text-slate-500 text-center">
                  Pilih akun Google <strong>{verifiedEmail}</strong> pada jendela yang muncul untuk mengaktifkan sesi aman.
                </p>
              </div>
            ) : !otpSentEmail ? (
              <form onSubmit={handleRequestOtp} className="space-y-3" noValidate>
                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium text-slate-700">Alamat Email Terdaftar</span>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      value={emailInput}
                      onChange={(e) => {
                        setEmailInput(e.target.value);
                        if (otpError) setOtpError(null);
                      }}
                      placeholder="nama@gmail.com"
                      disabled={otpBusy || loading}
                      required
                      className="w-full h-11 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>
                </label>
                <button
                  type="submit"
                  disabled={otpBusy || otpStatus === 'checking'}
                  className="w-full min-h-11 flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-60"
                >
                  {otpBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                  {otpBusy ? 'Mengirim Kode...' : 'Kirim Kode OTP ke Email'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-3" noValidate>
                <div className="text-xs text-slate-600 flex items-center justify-between gap-2">
                  <span className="truncate">
                    Kode dikirim ke <strong className="text-slate-900">{otpSentEmail}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setOtpSentEmail(null);
                      setOtpCode('');
                      setOtpMessage(null);
                      setOtpError(null);
                    }}
                    className="text-blue-700 font-medium hover:underline shrink-0"
                  >
                    Ganti Email
                  </button>
                </div>

                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium text-slate-700">Kode OTP 6 Digit</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => {
                      setOtpCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6));
                      if (otpError) setOtpError(null);
                    }}
                    placeholder="123456"
                    disabled={otpBusy || loading}
                    className="w-full h-12 px-4 text-center font-mono text-xl tracking-[0.5em] font-bold rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </label>

                <button
                  type="submit"
                  disabled={otpBusy || loading || otpCode.length !== 6}
                  className="w-full min-h-11 flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 disabled:opacity-60"
                >
                  {otpBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  {otpBusy ? 'Memverifikasi...' : 'Verifikasi & Masuk'}
                </button>

                <button
                  type="button"
                  disabled={otpBusy || cooldownSec > 0}
                  onClick={() => handleRequestOtp()}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {cooldownSec > 0 ? `Kirim ulang dalam ${cooldownSec} detik` : 'Kirim Ulang Kode OTP'}
                </button>
              </form>
            )}
          </div>
        ) : (
          <form onSubmit={handleGoogleSubmit} className="space-y-3.5" noValidate>
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-12 flex items-center justify-center gap-3 px-4 py-3 text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center shrink-0">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                </span>
              )}
              <span>{loading ? 'Menghubungkan...' : 'Masuk dengan Google'}</span>
            </button>

            <label className="block space-y-1.5 pt-1">
              <span className="block text-[11px] font-medium text-slate-500">
                Email Google (opsional — jika banyak akun di perangkat)
              </span>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={emailInput}
                  onChange={(e) => {
                    setEmailInput(e.target.value);
                    if (inputError) setInputError(null);
                  }}
                  placeholder="nama@gmail.com (opsional)"
                  disabled={loading}
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition-colors disabled:opacity-60"
                />
              </div>
              {inputError && <span className="block text-[11px] text-rose-600">{inputError}</span>}
            </label>
          </form>
        )}

        <div className="mt-5 text-center space-y-2">
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Belum terdaftar? Hubungi Admin atau PIC / Agen Anda.
          </p>
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Hubungi via WhatsApp
          </a>
        </div>

        <div className="mt-5 pt-5 border-t border-slate-100 flex justify-center empty:hidden">
          <PWAInstallButton compact />
        </div>
      </main>
    </div>
  );
}
