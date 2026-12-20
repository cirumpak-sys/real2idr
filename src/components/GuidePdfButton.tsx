import { useState } from 'react';
import { BookOpen, Loader2 } from 'lucide-react';
import { exportOperatingGuidePdf } from '../lib/guidePdf';
import { useToast } from './ToastProvider';

interface GuidePdfButtonProps {
  businessName?: string;
  compact?: boolean;
  className?: string;
}

export function GuidePdfButton({ businessName, compact = false, className }: GuidePdfButtonProps) {
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);

  const handleDownload = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await exportOperatingGuidePdf(businessName || 'Hamra Exchange');
      notify('Panduan Pengoperasian PDF bergambar berhasil diunduh.', 'success');
    } catch {
      notify('Gagal membuat Panduan Pengoperasian PDF.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const defaultCls = compact
    ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60'
    : 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/80 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60';

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={busy}
      className={className || defaultCls}
      title="Unduh Panduan Pengoperasian PDF lengkap dengan gambar"
    >
      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookOpen className="w-3.5 h-3.5" />}
      <span>{busy ? 'Menyiapkan PDF...' : compact ? 'Panduan PDF' : 'Unduh Panduan PDF (Bergambar)'}</span>
    </button>
  );
}
