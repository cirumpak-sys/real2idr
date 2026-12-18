import { useState } from 'react';
import { Download, Monitor, Share, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Modal } from './Modal';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const baseCls = compact
    ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0'
    : 'inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0';

  if (isInstallable) {
    return (
      <button type="button" onClick={install} className={baseCls}>
        <Download className="w-3.5 h-3.5" />
        <span>Pasang Aplikasi</span>
      </button>
    );
  }

  return (
    <>
      <button type="button" onClick={() => setShowGuide(true)} className={baseCls}>
        <Download className="w-3.5 h-3.5" />
        <span>{isIOS ? 'Pasang di iOS' : 'Cara Pasang'}</span>
      </button>

      {showGuide && (
        <Modal
          title="Pasang Hamra Exchange di Perangkat Anda"
          subtitle="Berjalan seperti aplikasi asli di iOS, Android, dan Windows"
          onClose={() => setShowGuide(false)}
          maxWidthClass="max-w-md"
        >
          <div className="space-y-4 text-xs text-slate-700 leading-relaxed">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-slate-700" />
                iPhone / iPad (Safari)
              </div>
              <p>
                1. Buka tautan ini di <strong>Safari</strong>.<br />
                2. Ketuk tombol <Share className="w-3.5 h-3.5 inline mx-0.5" /> <strong>Bagikan (Share)</strong>.<br />
                3. Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama</strong>.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-emerald-700" />
                Android (Chrome)
              </div>
              <p>
                1. Buka tautan ini di <strong>Google Chrome</strong>.<br />
                2. Ketuk ikon menu <strong>⋮</strong> di kanan atas.<br />
                3. Pilih <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <Monitor className="w-4 h-4 text-blue-700" />
                Windows / Mac (Chrome / Edge)
              </div>
              <p>
                1. Buka tautan ini di <strong>Edge</strong> atau <strong>Chrome</strong>.<br />
                2. Klik ikon <strong>Pasang / Instal</strong> di sisi kanan kolom alamat browser.<br />
                3. Aplikasi akan muncul di Start Menu / Desktop Anda.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
            >
              Mengerti
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
