import { Check, Eye, FileDown, X } from 'lucide-react';
import type { TransactionRecord } from '../types';
import { fmtDT, fmtIDR } from '../lib/format';
import { exportTransactionReceiptPdf } from '../lib/pdf';
import { TxStatusBadge, TxTypeBadge } from './StatusBadge';
import { useToast } from './ToastProvider';

interface TxTableProps {
  transactions: TransactionRecord[];
  isAdminView: boolean;
  businessName?: string;
  onViewProof?: (tx: TransactionRecord) => void;
  onApprove?: (tx: TransactionRecord) => void;
  onReject?: (tx: TransactionRecord) => void;
  busyTxId?: string | null;
}

export function TxTable({
  transactions,
  isAdminView,
  businessName,
  onViewProof,
  onApprove,
  onReject,
  busyTxId,
}: TxTableProps) {
  const { notify } = useToast();

  const handleDownloadTxPdf = async (tx: TransactionRecord) => {
    try {
      await exportTransactionReceiptPdf(tx, businessName || 'Hamra Exchange');
      notify(`Bukti transaksi ${tx.id} diunduh.`, 'success');
    } catch {
      notify('Gagal membuat file PDF.', 'error');
    }
  };
  if (!transactions.length) {
    return (
      <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl">
        Belum ada catatan transaksi.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
      <table className="w-full text-left border-collapse text-xs min-w-[720px]">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
            {isAdminView && <th className="py-3 px-4">Pembeli</th>}
            <th className="py-3 px-4">Waktu</th>
            <th className="py-3 px-4">Jenis</th>
            <th className="py-3 px-4">Keterangan &amp; Rekening</th>
            <th className="py-3 px-4 text-right">Jumlah (IDR)</th>
            <th className="py-3 px-4">Bukti</th>
            <th className="py-3 px-4">Status</th>
            {isAdminView && <th className="py-3 px-4 text-right">Aksi</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {transactions.map((t) => {
            const isCredit = t.direction === 'credit';
            const busy = busyTxId === t.id;
            return (
              <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                {isAdminView && (
                  <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                    <div>{t.userName}</div>
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">{t.customerId}</div>
                  </td>
                )}
                <td className="py-3 px-4 text-slate-600 font-mono tabular-nums whitespace-nowrap">
                  {fmtDT(t.createdAt)}
                </td>
                <td className="py-3 px-4">
                  <TxTypeBadge type={t.type} />
                </td>
                <td className="py-3 px-4 max-w-xs">
                  <div className="text-slate-800 break-words">{t.note || t.method}</div>
                  {t.orderId && (
                    <div className="font-mono text-[11px] text-blue-700 mt-0.5">{t.orderId}</div>
                  )}
                  {t.bankSplits && t.bankSplits.length > 1 ? (
                    <div className="mt-1 space-y-0.5 border-l-2 border-emerald-300 pl-2">
                      <div className="text-[11px] font-semibold text-emerald-800">
                        Multi-Rekening ({t.bankSplits.length} bank)
                      </div>
                      {t.bankSplits.map((sp) => (
                        <div
                          key={`${t.id}-${sp.bankId}`}
                          className="font-mono text-[11px] text-slate-600 tabular-nums"
                        >
                          {sp.bankName} · {sp.bankAccount}: <span className="font-semibold text-slate-800">{fmtIDR(sp.amount)}</span>
                        </div>
                      ))}
                    </div>
                  ) : t.bankSnapshot ? (
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      {t.bankSnapshot.bankName} · {t.bankSnapshot.bankAccount}
                    </div>
                  ) : null}
                </td>
                <td
                  className={`py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                    isCredit ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {isCredit ? '+' : '−'} {fmtIDR(t.amount)}
                </td>
                <td className="py-3 px-4 whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5">
                    {(t.proofId || t.bankSplits?.some((s) => Boolean(s.proofId))) && onViewProof && (
                      <button
                        type="button"
                        onClick={() => onViewProof(t)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Lihat
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDownloadTxPdf(t)}
                      title="Unduh bukti transaksi PDF"
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      PDF
                    </button>
                  </div>
                </td>
                <td className="py-3 px-4">
                  <TxStatusBadge status={t.status} />
                </td>
                {isAdminView && (
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {t.status === 'pending' && (t.type === 'deposit' || t.type === 'order_payment') ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onApprove?.(t)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 rounded-md hover:bg-emerald-700 transition-colors disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Setujui
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onReject?.(t)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 transition-colors disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" />
                          Tolak
                        </button>
                      </div>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
