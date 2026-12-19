import { useEffect, useState, type ReactNode } from 'react';
import { Loader2, X } from 'lucide-react';
import { fetchProofImage } from '../lib/services';
import { fmtIDR, safeDataUrl } from '../lib/format';
import type { BankSnapshot, BankSplitEntry } from '../types';
import { extractFriendlyError } from '../firebase';

interface ModalProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidthClass?: string;
}

export function Modal({ title, subtitle, onClose, children, maxWidthClass = 'max-w-lg' }: ModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className={`bg-white border border-slate-200 rounded-xl shadow-xl w-full ${maxWidthClass} max-h-[90vh] flex flex-col animate-fade-in`}>
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-100">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900 truncate">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition-colors"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

interface ProofViewerModalProps {
  proofId: string;
  title: string;
  meta?: string;
  bankSnapshot?: BankSnapshot | null;
  bankSplits?: BankSplitEntry[] | null;
  onClose: () => void;
}

export function ProofViewerModal({
  proofId,
  title,
  meta,
  bankSnapshot,
  bankSplits,
  onClose,
}: ProofViewerModalProps) {
  const [activeProofId, setActiveProofId] = useState(proofId);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    setActiveProofId(proofId);
  }, [proofId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchProofImage(activeProofId)
      .then((res) => {
        if (!active) return;
        const clean = safeDataUrl(res?.dataUrl);
        if (!clean) {
          setError('Bukti gambar tidak ditemukan atau format tidak valid.');
        } else {
          setDataUrl(clean);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(extractFriendlyError(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeProofId]);

  const distinctProofIds = bankSplits
    ? Array.from(new Set(bankSplits.map((s) => s.proofId).filter((id): id is string => Boolean(id))))
    : [];
  const showMultipleProofTabs = distinctProofIds.length > 1;

  return (
    <Modal title={title} subtitle={meta} onClose={onClose} maxWidthClass="max-w-xl">
      {bankSplits && bankSplits.length > 1 ? (
        <div className="mb-4 p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-2.5">
          <div className="font-semibold text-slate-800">
            Rincian Transfer Multi-Rekening ({bankSplits.length} Bank)
          </div>
          <div className="divide-y divide-slate-200">
            {bankSplits.map((sp) => {
              const isSelectedProof = Boolean(sp.proofId) && activeProofId === sp.proofId;
              return (
                <div key={sp.bankId} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">
                      {sp.bankName} — <span className="font-mono tabular-nums">{sp.bankAccount}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">a.n {sp.bankHolder}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                      {fmtIDR(sp.amount)}
                    </span>
                    {showMultipleProofTabs && sp.proofId && (
                      <button
                        type="button"
                        onClick={() => setActiveProofId(sp.proofId!)}
                        className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                          isSelectedProof
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {isSelectedProof ? 'Ditampilkan' : 'Lihat Bukti'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : bankSnapshot ? (
        <div className="mb-4 p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Bank Tujuan</span>
            <span className="font-semibold text-slate-900">{bankSnapshot.bankName}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">No. Rekening</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">{bankSnapshot.bankAccount}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Atas Nama</span>
            <span className="font-medium text-slate-900">{bankSnapshot.bankHolder}</span>
          </div>
        </div>
      ) : null}

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center text-slate-500 gap-2">
          <Loader2 className="w-6 h-6 animate-spin" />
          <span className="text-sm">Memuat bukti terverifikasi...</span>
        </div>
      ) : error ? (
        <div className="py-12 text-center text-sm text-rose-700 bg-rose-50 rounded-lg border border-rose-200">
          {error}
        </div>
      ) : (
        <div className="bg-slate-100 rounded-lg p-2 flex items-center justify-center border border-slate-200">
          <img
            src={dataUrl || ''}
            alt={title}
            referrerPolicy="no-referrer"
            className="max-h-[65vh] w-auto rounded-md object-contain"
          />
        </div>
      )}
    </Modal>
  );
}
