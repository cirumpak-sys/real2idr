import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  User,
  UserPlus,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { BrandLogo } from './BrandLogo';
import { buildUnregisteredWaMessage, isValidNormalizedPhone, normalizePhone, supportWaLink } from '../lib/format';
import { LIMITS } from '../types';

interface LoginViewProps {
  loading: boolean;
  error: string | null;
  supportPhone?: string;
  onEmailLogin: (email: string, password: string) => Promise<void>;
  onBuyerRegister: (name: string, phone: string, email: string, password: string) => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
  onGoogleLogin: (emailHint?: string) => void;
}

type AuthScreen = 'login' | 'register' | 'forgot';

const EMAIL_RE = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;

export function LoginView({
  loading,
  error,
  supportPhone,
  onEmailLogin,
  onBuyerRegister,
  onResetPassword,
  onGoogleLogin,
}: LoginViewProps) {
  const [screen, setScreen] = useState<AuthScreen>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [localError, setLocalError] = useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);

  const switchScreen = (next: AuthScreen) => {
    setScreen(next);
    setLocalError(null);
    setLocalSuccess(null);
    setShowPassword(false);
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleaned)) {
      setLocalError('Masukkan alamat email yang valid (contoh: nama@gmail.com).');
      return;
    }
    if (!password) {
      setLocalError('Masukkan kata sandi Anda.');
      return;
    }
    setLocalError(null);
    setLocalSuccess(null);
    await onEmailLogin(cleaned, password);
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = fullName.trim();
    const cleanedEmail = email.trim().toLowerCase();
    const cleanPhone = normalizePhone(phone);

    if (cleanName.length < 2) {
      setLocalError('Masukkan nama lengkap Anda (minimal 2 huruf).');
      return;
    }
    if (!isValidNormalizedPhone(cleanPhone)) {
      setLocalError('Masukkan nomor WhatsApp aktif yang valid (8–18 digit angka).');
      return;
    }
    if (!EMAIL_RE.test(cleanedEmail)) {
      setLocalError('Masukkan alamat email yang valid (contoh: nama@gmail.com).');
      return;
    }
    if (password.length < 6) {
      setLocalError('Kata sandi minimal 6 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Konfirmasi kata sandi tidak sama.');
      return;
    }

    setLocalError(null);
    setLocalSuccess(null);
    await onBuyerRegister(cleanName, cleanPhone, cleanedEmail, password);
  };

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleaned)) {
      setLocalError('Masukkan alamat email yang terdaftar untuk menerima tautan reset kata sandi.');
      return;
    }
    setLocalError(null);
    setLocalSuccess(null);
    try {
      await onResetPassword(cleaned);
      setLocalSuccess(`Tautan reset kata sandi telah dikirim ke ${cleaned}. Cek kotak masuk atau folder Spam.`);
    } catch {
      // Error surfaced through `error` prop
    }
  };

  const activeError = localError || error;
  const waHref = supportWaLink(
    supportPhone,
    buildUnregisteredWaMessage(email.trim().toLowerCase() || undefined)
  );

  return (
    <div className="min-h-dvh bg-slate-50 flex flex-col items-center justify-center p-5 sm:p-8">
      <main className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col items-center text-center mb-6">
          <BrandLogo variant="hero" />
          <p className="text-xs text-slate-500 mt-3 leading-relaxed">
            {screen === 'login' && 'Masuk dengan email dan kata sandi Anda. Mendukung iCloud Keychain / Face ID di iOS & Mac.'}
            {screen === 'register' && 'Daftar akun baru khusus Pembeli. Akun Kurir, PIC / Agen, dan Investor dibuat oleh Admin.'}
            {screen === 'forgot' && 'Masukkan email terdaftar Anda untuk mengatur ulang kata sandi.'}
          </p>
        </div>

        {activeError && (
          <div
            role="alert"
            className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-2 leading-relaxed"
          >
            <p className="font-medium">{activeError}</p>
            {screen === 'login' && (
              <button
                type="button"
                onClick={() => switchScreen('register')}
                className="inline-flex items-center gap-1.5 font-semibold text-blue-700 hover:underline"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Email belum terdaftar? Daftar sebagai Pembeli
              </button>
            )}
          </div>
        )}

        {localSuccess && (
          <div className="mb-4 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2 leading-relaxed">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{localSuccess}</span>
          </div>
        )}

        {/* LOGIN FORM */}
        {screen === 'login' && (
          <div className="space-y-4">
            <form onSubmit={handleLoginSubmit} className="space-y-3.5" noValidate>
              <label className="block space-y-1.5">
                <span className="block text-xs font-medium text-slate-700">Email</span>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    name="email"
                    inputMode="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (localError) setLocalError(null);
                    }}
                    placeholder="nama@gmail.com"
                    disabled={loading}
                    required
                    className="w-full h-11 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>
              </label>

              <label className="block space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-xs font-medium text-slate-700">Kata Sandi</span>
                  <button
                    type="button"
                    onClick={() => switchScreen('forgot')}
                    className="text-[11px] font-medium text-blue-700 hover:underline"
                  >
                    Lupa password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (localError) setLocalError(null);
                    }}
                    placeholder="Masukkan kata sandi"
                    disabled={loading}
                    required
                    className="w-full h-11 pl-9 pr-10 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-11 flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors disabled:opacity-60 cursor-pointer"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{loading ? 'Memproses...' : 'Masuk'}</span>
              </button>
            </form>

            {/* Buyer Self-Registration CTA */}
            <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/80 text-center space-y-1.5">
              <p className="text-xs text-slate-700">Pembeli baru dan email belum terdaftar?</p>
              <button
                type="button"
                onClick={() => switchScreen('register')}
                className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-800 hover:underline cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Daftar Akun Pembeli Baru
              </button>
            </div>

            {/* Subtle Optional Google Login (for existing Google accounts) */}
            <div className="pt-2 space-y-2.5">
              <div className="flex items-center gap-3 text-[11px] text-slate-400">
                <span className="h-px flex-1 bg-slate-200" />
                <span>atau</span>
                <span className="h-px flex-1 bg-slate-200" />
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => onGoogleLogin(email.trim().toLowerCase() || undefined)}
                className="w-full min-h-10 flex items-center justify-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
                <span>Masuk dengan Google</span>
              </button>
            </div>
          </div>
        )}

        {/* BUYER REGISTRATION FORM */}
        {screen === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="space-y-3" noValidate>
            <button
              type="button"
              onClick={() => switchScreen('login')}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Kembali ke Halaman Masuk
            </button>

            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-700">Nama Lengkap *</span>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  maxLength={LIMITS.NAME_MAX}
                  placeholder="Contoh: Ahmad Fauzi"
                  disabled={loading}
                  required
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
            </label>

            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-700">Nomor WhatsApp Aktif *</span>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  maxLength={22}
                  placeholder="08xxxxxxxxxx"
                  disabled={loading}
                  required
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm font-mono tabular-nums focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
            </label>

            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-700">Alamat Email *</span>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@gmail.com"
                  disabled={loading}
                  required
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
            </label>

            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-700">Kata Sandi (min. 6 karakter) *</span>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Buat kata sandi"
                  disabled={loading}
                  required
                  className="w-full h-10 pl-9 pr-10 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-700">Ulangi Kata Sandi *</span>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ketik ulang kata sandi"
                  disabled={loading}
                  required
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-11 mt-1 flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
              <span>{loading ? 'Mendaftarkan...' : 'Daftar Akun Pembeli'}</span>
            </button>

            <p className="text-[11px] text-slate-500 text-center leading-relaxed pt-1">
              Setelah mendaftar, kami akan mengirim tautan verifikasi ke email Anda. Akun Kurir, PIC / Agen, dan Investor hanya dibuat melalui halaman Admin.
            </p>
          </form>
        )}

        {/* FORGOT PASSWORD FORM */}
        {screen === 'forgot' && (
          <form onSubmit={handleForgotSubmit} className="space-y-3.5" noValidate>
            <button
              type="button"
              onClick={() => switchScreen('login')}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Kembali ke Halaman Masuk
            </button>

            <label className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-700">Email Terdaftar</span>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@gmail.com"
                  disabled={loading}
                  required
                  className="w-full h-11 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-11 flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{loading ? 'Mengirim...' : 'Kirim Tautan Reset Password'}</span>
            </button>
          </form>
        )}

        <div className="mt-5 text-center space-y-1.5">
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Butuh bantuan akun Kurir, PIC / Agen, atau Investor?
          </p>
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Hubungi Admin via WhatsApp
          </a>
        </div>

        <div className="mt-5 pt-5 border-t border-slate-100 flex justify-center empty:hidden">
          <PWAInstallButton compact />
        </div>
      </main>
    </div>
  );
}
