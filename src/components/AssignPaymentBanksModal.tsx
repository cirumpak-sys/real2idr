import { useMemo, useState, type FormEvent } from 'react';
import { Building2, Calculator, CheckCircle2, Loader2 } from 'lucide-react';
import { LIMITS, type BankAccount, type OrderRecord, type UserProfile } from '../types';
import { fmtIDR } from '../lib/format';
import { assignOrderPaymentBanks } from '../lib/services';
import { extractFriendlyError } from '../firebase';
import { useToast } from './ToastProvider';
import { Modal } from './Modal';

interface AssignPaymentBanksModalProps {
  admin: UserProfile;
  order: OrderRecord;
  banks: BankAccount[];
  onClose: () => void;
  onSaved?: (orderId: string, movedToProcessing: boolean) => void;
}

export function AssignPaymentBanksModal({
  admin,
  order,
  banks,
  onClose,
  onSaved,
}: AssignPaymentBanksModalProps) {
  const { notify } = useToast();
  const activeBanks = useMemo(() => banks.filter((b) => b.active), [banks]);
  const verifiedPaid = Math.max(0, Number(order.verifiedPaidIdr || 0));
  const remainingIdr = Math.max(0, Number(order.equivalentIdr || 0) - verifiedPaid);

  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const existing = order.assignedPaymentBanks?.map((b) => b.bankId) || [];
    return existing.filter((id) => activeBanks.some((b) => b.id === id)).slice(0, 5);
  });
  const [amounts, setAmounts] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const b of order.assignedPaymentBanks || []) {
      init[b.bankId] = String(Math.round(b.amount));
    }
    return init;
  });
  const [note, setNote] = useState(
    order.paymentInstructionNote ||
      'Transfer dibagi ke beberapa rekening untuk mencegah limit transfer harian.'
  );
  const [moveToProcessing, setMoveToProcessing] = useState(order.status === 'pending');
  const [saving, setSaving] = useState(false);

  const selectedBanks = useMemo(
    () => activeBanks.filter((b) => selectedIds.includes(b.id)),
    [activeBanks, selectedIds]
  );

  const totalAllocated = useMemo(
    () =>
      selectedBanks.reduce((sum, b) => {
        const val = Math.round(Number(amounts[b.id] || 0));
        return sum + (Number.isFinite(val) && val > 0 ? val : 0);
      }, 0),
    [selectedBanks, amounts]
  );

  const allValid =
    selectedBanks.length > 0 &&
    selectedBanks.every((b) => {
      const v = Math.round(Number(amounts[b.id] || 0));
      return Number.isFinite(v) && v > 0;
    });

  const diffIdr = totalAllocated - remainingIdr;

  const toggleBank = (bankId: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(bankId)) {
        return prev.filter((id) => id !== bankId);
      }
      if (prev.length >= 5) {
        notify('Maksimal 5 rekening pembayaran per pesanan.', 'info');
        return prev;
      }
      const next = [...prev, bankId];
      // Auto-fill if only 1 bank selected and empty
      if (next.length === 1 && !amounts[bankId] && remainingIdr > 0) {
        setAmounts((old) => ({ ...old, [bankId]: String(remainingIdr) }));
      }
      return next;
    });
  };

  const handleSplitEvenly = () => {
    if (selectedBanks.length === 0 || remainingIdr <= 0) return;
    const count = selectedBanks.length;
    const base = Math.floor(remainingIdr / count);
    const remainder = remainingIdr - base * count;
    const next: Record<string, string> = { ...amounts };
    selectedBanks.forEach((b, idx) => {
      next[b.id] = String(base + (idx === 0 ? remainder : 0));
    });
    setAmounts(next);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!allValid || saving) return;
    setSaving(true);
    try {
      await assignOrderPaymentBanks(admin, order, {
        splits: selectedBanks.map((bank) => ({
          bank,
          amount: Math.round(Number(amounts[bank.id] || 0)),
        })),
        note,
        moveToProcessing,
      });
      const moved = moveToProcessing && order.status === 'pending';
      notify(
        moved
          ? `Pesanan ${order.id} diproses & ${selectedBanks.length} rekening pembayaran dikirim ke pembeli.`
          : `${selectedBanks.length} rekening pembayaran pesanan ${order.id} diperbarui.`,
        'success'
      );
      onSaved?.(order.id, moved);
      onClose();
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Berikan Rekening Pembayaran (Multi-Rekening)"
      subtitle={`Order ${order.id} · ${order.customerName} — Tagihan ${fmtIDR(order.equivalentIdr)}`}
      onClose={onClose}
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-3 gap-2 text-xs">
          <div>
            <div className="text-slate-500">Total Tagihan</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              {fmtIDR(order.equivalentIdr)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Sudah Terverifikasi</div>
            <div className="font-mono font-bold text-emerald-700 tabular-nums mt-0.5">
              {fmtIDR(verifiedPaid)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-slate-500">Sisa Dibayar</div>
            <div className="font-mono font-bold text-blue-700 tabular-nums mt-0.5">
              {fmtIDR(remainingIdr)}
            </div>
          </div>
        </div>

        {activeBanks.length === 0 ? (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            Belum ada rekening bank aktif. Tambahkan rekening di menu <strong>Pengaturan</strong> terlebih dahulu.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Building2 className="w-4 h-4 text-slate-600" />
                Pilih 1–5 Rekening Tujuan
              </div>
              {selectedBanks.length > 0 && remainingIdr > 0 && (
                <button
                  type="button"
                  onClick={handleSplitEvenly}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-semibold hover:bg-blue-100"
                >
                  <Calculator className="w-3 h-3" />
                  Bagi Rata Otomatis
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-48 overflow-y-auto pr-1">
              {activeBanks.map((b) => {
                const checked = selectedIds.includes(b.id);
                return (
                  <label
                    key={b.id}
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                      checked
                        ? 'border-blue-600 bg-blue-50/60'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBank(b.id)}
                      className="mt-0.5 w-4 h-4 accent-blue-600 rounded"
                    />
                    <div className="min-w-0 flex-1 text-xs">
                      <div className="font-semibold text-slate-900">{b.bankName}</div>
                      <div className="font-mono text-blue-700 font-semibold tabular-nums">
                        {b.bankAccount}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">a.n {b.bankHolder}</div>
                    </div>
                  </label>
                );
              })}
            </div>

            {selectedBanks.length > 0 && (
              <div className="space-y-2.5">
                <div className="text-xs font-medium text-slate-700">
                  Nominal per Rekening (cegah limit transfer)
                </div>
                {selectedBanks.map((bank) => (
                  <div
                    key={bank.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">
                        {bank.bankName} — <span className="font-mono text-blue-700">{bank.bankAccount}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">a.n {bank.bankHolder}</div>
                    </div>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max={LIMITS.MAX_AMOUNT_IDR}
                      step="1"
                      value={amounts[bank.id] || ''}
                      onChange={(e) => setAmounts((prev) => ({ ...prev, [bank.id]: e.target.value }))}
                      placeholder="Nominal IDR"
                      required
                      className="w-40 h-9 px-3 rounded-lg bg-white border border-slate-300 text-xs font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>
                ))}

                <div
                  className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                    diffIdr === 0
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <div className="inline-flex items-center gap-1.5 font-medium">
                    {diffIdr === 0 && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                    <span>
                      Total Alokasi ({selectedBanks.length} rekening)
                      {diffIdr !== 0 && remainingIdr > 0 && (
                        <span className="ml-1">
                          · {diffIdr < 0 ? `Kurang ${fmtIDR(Math.abs(diffIdr))}` : `Lebih ${fmtIDR(diffIdr)}`}
                        </span>
                      )}
                    </span>
                  </div>
                  <span className="font-mono font-bold tabular-nums">{fmtIDR(totalAllocated)}</span>
                </div>
              </div>
            )}
          </div>
        )}

        <label className="block space-y-1">
          <span className="block text-xs font-medium text-slate-600">Catatan Pembayaran untuk Pembeli</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={400}
            placeholder="Contoh: Transfer bertahap sesuai limit harian bank."
            className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
          />
        </label>

        {order.status === 'pending' && (
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-50/60 border border-blue-200 cursor-pointer text-xs">
            <input
              type="checkbox"
              checked={moveToProcessing}
              onChange={(e) => setMoveToProcessing(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-blue-600 rounded"
            />
            <span className="text-blue-950">
              <strong>Sekaligus ubah status pesanan menjadi Diproses</strong> sehingga rekening langsung muncul di halaman Pembeli.
            </span>
          </label>
        )}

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
            disabled={!allValid || saving || activeBanks.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {saving ? 'Menyimpan...' : 'Simpan & Kirim ke Pembeli'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
