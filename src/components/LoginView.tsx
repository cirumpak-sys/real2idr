import { ArrowLeftRight, CheckCircle2, Lock, ShieldCheck, Users } from 'lucide-react';

interface LoginViewProps {
  loading: boolean;
  error: string | null;
  onLogin: () => void;
}

export function LoginView({ loading, error, onLogin }: LoginViewProps) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Brand & Trust Column */}
      <div className="lg:w-1/2 bg-slate-900 text-white p-8 sm:p-12 lg:p-16 flex flex-col justify-between">
        <div>
          <div className="inline-flex items-center gap-2.5 text-white font-semibold text-lg tracking-tight">
            <div className="w-9 h-9 rounded-lg bg-emerald-600 flex items-center justify-center">
              <ArrowLeftRight className="w-5 h-5" />
            </div>
            <span>AUFA Exchange</span>
          </div>
        </div>

        <div className="my-12 max-w-lg">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-balance">
            Sistem penukaran IDR ke SAR yang aman, tercatat, dan real-time.
          </h1>
          <p className="mt-4 text-slate-300 text-base leading-relaxed">
            Dirancang untuk operasional Admin, Sales, Pengirim, dan Pembeli dengan verifikasi akun Google,
            database terpusat, serta pencatatan saldo otomatis tanpa celah manipulasi.
          </p>

          <div className="mt-10 space-y-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-white">Transaksi &amp; Saldo Terproteksi Atomik</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Pencegahan double-approval deposit, potong saldo real-time, dan refund otomatis saat order dibatalkan.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Users className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-white">Auto-Daftar Pembeli Pertama</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Admin dan Sales otomatis menambahkan data pembeli baru saat pesanan pertama dibuat berdasarkan nomor WhatsApp.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-white">Akses Berbasis Peran &amp; Log Audit</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Pemisahan hak akses ketat dan jejak audit permanen untuk setiap perubahan order, rekening, dan saldo.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-400 flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          <span>IDR ⇄ SAR Multi-Rekening Operations</span>
        </div>
      </div>

      {/* Sign-In Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 shadow-xs">
          <div className="mb-7">
            <h2 className="text-xl font-bold text-slate-900">Masuk ke Dasbor</h2>
            <p className="text-sm text-slate-500 mt-1.5">
              Gunakan akun Google terverifikasi Anda. Pengguna baru akan otomatis terdaftar sebagai Pembeli.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 leading-relaxed">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={onLogin}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 transition-colors disabled:opacity-60"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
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
            {loading ? 'Menghubungkan ke Google...' : 'Masuk dengan Google'}
          </button>

          <div className="mt-6 pt-6 border-t border-slate-100 text-xs text-slate-500 space-y-2 leading-relaxed">
            <p>
              <strong className="text-slate-700">Untuk Tim Internal (Sales / Pengirim):</strong> masuk menggunakan Google terlebih dahulu, lalu minta Admin mengubah peran akun Anda di menu Pengguna &amp; Akses.
            </p>
            <p>
              <strong className="text-slate-700">Untuk Pembeli:</strong> tidak ada PIN statis yang disimpan di browser. Semua akses dilindungi oleh autentikasi Google dan aturan keamanan database.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
