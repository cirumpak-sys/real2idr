import { useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Copy, Loader2, Upload } from 'lucide-react';
import {
  LIMITS,
  type BankAccount,
  type CustomerRecord,
  type OrderRecord,
  type TxMethod,
  type UserProfile,
} from '../types';
import { compressImageSecure, fmtIDR, makeId } from '../lib/format';
import { submitMultiBankDepositRequest } from '../lib/services';
import { extractFriendlyError } from '../firebase';
import { useToast } from './ToastProvider';
import { Modal } from './Modal';

interface OrderPaymentModalProps {
  buyer: UserProfile;
  customer: CustomerRecord;
  order: OrderRecord;
  banks: BankAccount[];
  onClose: () => void;
}

export function OrderPaymentModal({
  buyer,
  customer,
  order,
  banks,
  onClose,
}: OrderPaymentModalProps) {
  const { notify } = useToast();
  const activeBanks = useMemo(() => banks.filter((b) => b.active), [banks]);
  const assignedList = useMemo(() => {
    const raw = order.assignedPaymentBanks || [];
    return raw.filter((sp) => activeBanks.some((b) => b.id === sp.bankId));
  }, [order.assignedPaymentBanks, activeBanks]);

  const verifiedPaid = Math.max(0, Number(order.verifiedPaidIdr || 0));
  const remainingIdr = Math.max(0, Number(order.equivalentIdr || 0) - verifiedPaid);

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    assignedList.length > 0
      ? assignedList.map((s) => s.bankId)
      : activeBanks.slice(0, 1).map((b) => b.id)
  );
  const [amounts, setAmounts] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    if (assignedList.length > 0) {
      for (const sp of assignedList) {
        init[sp.bankId] = String(Math.round(sp.amount));
      }
    } else if (activeBanks[0] && remainingIdr > 0) {
      init[activeBanks[0].id] = String(remainingIdr);
    }
    return init;
  });
  const [splitProofs, setSplitProofs] = useState<
    Record<string, { dataUrl: string; mimeType: 'image/jpeg' }>
  >({});
  const [uploadingBankId, setUploadingBankId] = useState<string | null>(null);
  const [sharedProof, setSharedProof] = useState<{ dataUrl: string; mimeType: 'image/jpeg' } | null>(null);
  const [uploadingShared, setUploadingShared] = useState(false);
  const [method, setMethod] = useState<TxMethod>('transfer');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey] = useState(() => makeId('PAY'));

  const poolBanks = useMemo(() => {
    if (assignedList.length > 0) {
      return activeBanks.filter((b) => assignedList.some((sp) => sp.bankId === b.id));
    }
    return activeBanks;
  }, [activeBanks, assignedList]);

  const selectedBanks = poolBanks.filter((b) => selectedIds.includes(b.id));
  const totalTransfer = selectedBanks.reduce((sum, b) => {
    const v = Math.round(Number(amounts[b.id] || 0));
    return sum + (Number.isFinite(v) && v > 0 ? v : 0);
  }, 0);

  const allAmountsValid =
    selectedBanks.length > 0 &&
    selectedBanks.every((b) => {
      const v = Math.round(Number(amounts[b.id] || 0));
      return Number.isFinite(v) && v > 0;
    });

  const hasAnyProof =
    Boolean(sharedProof) || selectedBanks.some((b) => Boolean(splitProofs[b.id]));

  const toggleBank = (bankId: string) => {
    setSelectedIds((prev) =>
      prev.includes(bankId) ? prev.filter((id) => id !== bankId) : [...prev, bankId]
    );
  };

  const handleCopy = async (acc: string) => {
    try {
      await navigator.clipboard.writeText(acc);
      notify('Nomor rekening disalin.', 'success');
    } catch {
      notify('Gagal menyalin nomor rekening.', 'error');
    }
  };

  const handleSharedFile = async (file: File | undefined) => {
    if (!file) return;
    setUploadingShared(true);
    try {
      const compressed = await compressImageSecure(file);
      setSharedProof(compressed);
      notify('Bukti transfer siap dikirim.', 'success');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setUploadingShared(false);
    }
  };

  const handleSplitFile = async (bankId: string, file: File | undefined) => {
    if (!file) return;
    setUploadingBankId(bankId);
    try {
      const compressed = await compressImageSecure(file);
      setSplitProofs((prev) => ({ ...prev, [bankId]: compressed }));
      notify('Bukti transfer rekening ini siap dikirim.', 'success');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setUploadingBankId(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!allAmountsValid || !hasAnyProof || submitting) return;
    setSubmitting(true);
    try {
      const splitsPayload = selectedBanks.map((bank) => ({
        bank,
        amount: Math.round(Number(amounts[bank.id] || 0)),
        proof: splitProofs[bank.id] || null,
      }));
      await submitMultiBankDepositRequest(
        buyer,
        customer,
        splitsPayload,
        method,
        note,
        sharedProof,
        idempotencyKey,
        order.id
      );
      notify(
        `Bukti pembayaran ${fmtIDR(totalTransfer)} untuk pesanan ${order.id} berhasil dikirim! Menunggu verifikasi Admin.`,
        'success'
      );
      onClose();
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="Kirim Bukti Pembayaran Pesanan"
      subtitle={`Order ${order.id} · Sisa tagihan ${fmtIDR(remainingIdr)}`}
      onClose={onClose}
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 grid grid-cols-3 gap-2 text-xs">
          <div>
            <div className="text-blue-700">Total Tagihan</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              {fmtIDR(order.equivalentIdr)}
            </div>
          </div>
          <div>
            <div className="text-emerald-700">Terverifikasi</div>
            <div className="font-mono font-bold text-emerald-800 tabular-nums mt-0.5">
              {fmtIDR(verifiedPaid)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-blue-700">Sisa Bayar</div>
            <div className="font-mono font-bold text-blue-900 tabular-nums mt-0.5">
              {fmtIDR(remainingIdr)}
            </div>
          </div>
        </div>

        {order.paymentInstructionNote && (
          <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
            <strong>Catatan Admin:</strong> {order.paymentInstructionNote}
          </div>
        )}

        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-slate-800">
            Centang rekening yang sudah Anda transfer (bisa bertahap / multi-rekening):
          </div>
          {poolBanks.map((bank) => {
            const checked = selectedIds.includes(bank.id);
            const assignedAmt = assignedList.find((s) => s.bankId === bank.id)?.amount;
            const bProof = splitProofs[bank.id] || null;
            return (
              <div
                key={bank.id}
                className={`p-3.5 rounded-xl border space-y-2.5 transition-colors ${
                  checked ? 'border-emerald-500 bg-emerald-50/40' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <label className="flex items-start gap-2.5 cursor-pointer min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBank(bank.id)}
                      className="mt-0.5 w-4 h-4 accent-emerald-600 rounded"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">
                        {bank.bankName} — <span className="font-mono text-blue-700">{bank.bankAccount}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        a.n {bank.bankHolder}
                        {assignedAmt ? ` · Saran: ${fmtIDR(assignedAmt)}` : ''}
                      </div>
                    </div>
                  </label>
                  <button
                    type="button"
                    onClick={() => handleCopy(bank.bankAccount)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 text-[11px] font-medium hover:bg-slate-50"
                  >
                    <Copy className="w-3 h-3" />
                    Salin
                  </button>
                </div>

                {checked && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <label className="block space-y-1">
                      <span className="block text-[11px] font-medium text-slate-600">
                        Nominal Ditransfer (IDR) *
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max={LIMITS.MAX_DEPOSIT_IDR}
                        step="1"
                        value={amounts[bank.id] || ''}
                        onChange={(e) =>
                          setAmounts((prev) => ({ ...prev, [bank.id]: e.target.value }))
                        }
                        required
                        className="w-full h-9 px-3 rounded-lg bg-white border border-slate-300 text-xs font-mono tabular-nums focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                      />
                    </label>
                    <div className="space-y-1">
                      <span className="block text-[11px] font-medium text-slate-600">
                        Bukti Transfer Bank Ini
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="flex-1 h-9 px-2.5 rounded-lg border border-dashed border-slate-300 bg-white hover:border-emerald-500 cursor-pointer flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-700">
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => handleSplitFile(bank.id, e.target.files?.[0])}
                          />
                          {uploadingBankId === bank.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : bProof ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Siap · Ganti
                            </span>
                          ) : (
                            <>
                              <Upload className="w-3.5 h-3.5 text-slate-400" />
                              Unggah
                            </>
                          )}
                        </label>
                        {bProof && (
                          <img
                            src={bProof.dataUrl}
                            alt={`Bukti ${bank.bankName}`}
                            className="h-9 w-9 rounded-lg border border-slate-200 object-cover shrink-0"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs">
          <span className="font-medium text-emerald-900">
            Total Konfirmasi ({selectedBanks.length} rekening)
          </span>
          <span className="font-mono font-bold text-sm text-emerald-800 tabular-nums">
            {fmtIDR(totalTransfer)}
          </span>
        </div>

        {totalTransfer > remainingIdr && remainingIdr > 0 && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            Nominal melebihi sisa tagihan sebesar{' '}
            <strong className="font-mono">{fmtIDR(totalTransfer - remainingIdr)}</strong>. Setelah
            diverifikasi Admin, kelebihannya akan otomatis masuk ke saldo Anda.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="block text-xs font-medium text-slate-600">Metode</span>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as TxMethod)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-white"
            >
              <option value="transfer">Transfer Bank</option>
              <option value="ewallet">E-Wallet</option>
              <option value="cash">Setor Tunai</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="block text-xs font-medium text-slate-600">Catatan (Opsional)</span>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={LIMITS.NOTE_MAX}
              placeholder="Contoh: Transfer tahap 1 a.n Budi"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
            />
          </label>
        </div>

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-slate-600">
            Bukti Transfer Gabungan (opsional jika tiap rekening sudah diunggah)
          </span>
          <label className="flex items-center justify-center gap-2 p-3.5 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-emerald-500 cursor-pointer text-xs">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => handleSharedFile(e.target.files?.[0])}
            />
            {uploadingShared ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Memproses gambar...
              </>
            ) : sharedProof ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                <CheckCircle2 className="w-4 h-4" />
                Bukti gabungan siap dikirim · Klik untuk ganti
              </span>
            ) : (
              <>
                <Upload className="w-4 h-4 text-slate-400" />
                <span className="text-slate-700 font-medium">Pilih foto bukti transfer</span>
              </>
            )}
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={
              !allAmountsValid ||
              !hasAnyProof ||
              submitting ||
              remainingIdr <= 0 ||
              order.status === 'cancelled' ||
              order.paymentStatus === 'verified' ||
              order.paymentStatus === 'paid_balance' ||
              order.paymentStatus === 'refunded'
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {submitting ? 'Mengirim...' : 'Kirim Bukti Pembayaran'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
