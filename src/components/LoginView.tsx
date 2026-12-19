import { useState, type FormEvent } from 'react';
import { AlertTriangle, Loader2, Mail, MessageCircle } from 'lucide-react';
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

export function LoginView({
  loading,
  error,
  unregisteredEmail,
  supportPhone,
  onLogin,
}: LoginViewProps) {
  const { isInAppBrowser } = usePWAInstall();
  const [emailInput, setEmailInput] = useState(unregisteredEmail || '');
  const [inputError, setInputError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = emailInput.trim().toLowerCase();
    // Email field is optional so users can log in with 1 tap using Google account picker
    if (cleaned && !/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(cleaned)) {
      setInputError('Format email tidak valid (contoh: nama@gmail.com), atau kosongkan untuk langsung memilih akun Google.');
      return;
    }
    setInputError(null);
    onLogin(cleaned || undefined);
  };

  const waHref = supportWaLink(
    supportPhone,
    buildUnregisteredWaMessage(unregisteredEmail || emailInput.trim().toLowerCase() || undefined)
  );

  return (
    <div className="min-h-dvh bg-slate-50 flex flex-col items-center justify-center p-5 sm:p-8">
      <main className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-7 sm:p-8">
        <div className="flex flex-col items-center text-center mb-6">
          <BrandLogo variant="hero" />
          <p className="text-xs text-slate-500 mt-3 leading-relaxed">
            Masuk dengan akun Google yang sudah didaftarkan oleh <strong>Admin</strong> atau <strong>PIC / Agen</strong>.
          </p>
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

        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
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
