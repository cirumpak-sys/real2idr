import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Copy,
  FileDown,
  Loader2,
  MessageCircle,
  Plus,
  Upload,
  Wallet,
} from 'lucide-react';
import {
  LIMITS,
  type BankAccount,
  type CustomerRecord,
  type GlobalSettings,
  type OrderRecord,
  type TransactionRecord,
  type TxMethod,
  type UserProfile,
} from '../types';
import { compressImageSecure, fmtIDR, makeId, supportWaLink } from '../lib/format';
import { exportBuyerStatementPdf } from '../lib/pdf';
import { submitDepositRequest, updateOwnContactPhone } from '../lib/services';
import { extractFriendlyError } from '../firebase';
import { useToast } from './ToastProvider';
import { OrderCard } from './OrderCard';
import { TxTable } from './TxTable';
import { ProofViewerModal } from './Modal';
import { CashSarBanner } from './CashSarBanner';

interface BuyerViewProps {
  user: UserProfile;
  customer: CustomerRecord | null;
  banks: BankAccount[];
  orders: OrderRecord[];
  transactions: TransactionRecord[];
  settings?: GlobalSettings | null;
  businessName?: string;
  supportPhone?: string;
  onProfileUpdated: (name: string, phone: string) => void;
}

export function BuyerView({
  user,
  customer,
  banks,
  orders,
  transactions,
  settings = null,
  businessName,
  supportPhone,
  onProfileUpdated,
}: BuyerViewProps) {
  const { notify } = useToast();
  const [showDeposit, setShowDeposit] = useState(false);
  const [selectedBankId, setSelectedBankId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<TxMethod>('transfer');
  const [note, setNote] = useState('');
  const [proof, setProof] = useState<{ dataUrl: string; mimeType: 'image/jpeg' } | null>(null);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [submittingDeposit, setSubmittingDeposit] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => makeId('DEP'));

  const [phoneInput, setPhoneInput] = useState(user.phone || '');
  const [nameInput, setNameInput] = useState(user.name || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [viewProofOrder, setViewProofOrder] = useState<OrderRecord | null>(null);
  const [viewProofTx, setViewProofTx] = useState<TransactionRecord | null>(null);

  const activeBanks = banks.filter((b) => b.active);
  const selectedBank = activeBanks.find((b) => b.id === selectedBankId) || null;
  const pendingDeposits = transactions.filter((t) => t.type === 'deposit' && t.status === 'pending');
  const pendingTotal = pendingDeposits.reduce((s, t) => s + Number(t.amount || 0), 0);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateOwnContactPhone(user, nameInput, phoneInput);
      onProfileUpdated(nameInput.trim(), phoneInput.trim());
      notify('Data kontak tersimpan. Admin dapat memverifikasi dan menautkan akun Anda.', 'success');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setUploadingProof(true);
    try {
      const compressed = await compressImageSecure(file);
      setProof(compressed);
      notify('Bukti transfer siap dikirim.', 'success');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setUploadingProof(false);
    }
  };

  const handleCopyAccount = async (acc: string) => {
    try {
      await navigator.clipboard.writeText(acc);
      notify('Nomor rekening disalin.', 'success');
    } catch {
      notify('Gagal menyalin nomor rekening.', 'error');
    }
  };

  const handleDepositSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!customer || !selectedBank || !proof || submittingDeposit) return;
    setSubmittingDeposit(true);
    try {
      await submitDepositRequest(
        user,
        customer,
        selectedBank,
        Number(amount),
        method,
        note,
        proof,
        idempotencyKey
      );
      notify(`Permintaan deposit dikirim ke ${selectedBank.bankName} · ${selectedBank.bankAccount}.`, 'success');
      setAmount('');
      setNote('');
      setProof(null);
      setSelectedBankId('');
      setShowDeposit(false);
      setIdempotencyKey(makeId('DEP'));
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSubmittingDeposit(false);
    }
  };

  // Unlinked Buyer Onboarding Banner
  if (!customer || !user.customerId) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <CashSarBanner settings={settings} role="pembeli" />
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <div className="flex items-start gap-3 mb-5">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Menunggu Verifikasi &amp; Penautan Akun</h1>
              <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                Demi keamanan saldo dan privasi transaksi Anda, setiap akun Google pembeli harus diverifikasi dan ditautkan oleh Admin ke nomor WhatsApp yang terdaftar pada pesanan Anda.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4 pt-4 border-t border-slate-100">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="block text-xs font-medium text-slate-600">Nama Lengkap</span>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  maxLength={LIMITS.NAME_MAX}
                  required
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="block text-xs font-medium text-slate-600">Nomor WhatsApp Terdaftar</span>
                <input
                  type="tel"
                  inputMode="tel"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="08xxxxxxxxxx"
                  maxLength={22}
                  required
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </label>
            </div>
            <div className="text-xs text-slate-500">
              Email Google terverifikasi: <strong className="text-slate-700">{user.email}</strong>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60"
              >
                {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
                Simpan Data untuk Verifikasi Admin
              </button>
              <a
                href={supportWaLink(
                  supportPhone,
                  `Halo Admin / PIC / Agen Hamra Exchange, saya ${nameInput || user.name} (${user.email}) WA ${phoneInput || '-'} mohon bantuan penautan akun pembeli.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                Hubungi via WhatsApp
              </a>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <CashSarBanner settings={settings} role="pembeli" />

      {/* Balance Hero Card */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
            <Wallet className="w-3.5 h-3.5" />
            <span>Saldo Tersedia</span>
          </div>
          <div className="text-3xl sm:text-4xl font-bold font-mono tabular-nums mt-1.5 tracking-tight">
            {fmtIDR(customer.balanceIdr)}
          </div>
          <div className="text-xs text-slate-400 mt-2">
            {customer.name} · WA {customer.phone}
            {pendingDeposits.length > 0 && (
              <span className="text-amber-400 font-medium ml-2">
                · {pendingDeposits.length} deposit menunggu verifikasi ({fmtIDR(pendingTotal)})
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                await exportBuyerStatementPdf(customer, orders, transactions, businessName || 'Hamra Exchange');
                notify('Laporan saldo & riwayat PDF diunduh.', 'success');
              } catch {
                notify('Gagal membuat file PDF.', 'error');
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-800 border border-slate-700 rounded-xl hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            Unduh PDF
          </button>
          <a
            href={supportWaLink(
              supportPhone,
              `Halo Admin / PIC / Agen Hamra Exchange, saya ${customer.name} (WA ${customer.phone}) ingin konfirmasi saldo / pesanan.`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-emerald-300 bg-slate-800 border border-slate-700 rounded-xl hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-4 h-4" />
            WhatsApp Admin
          </a>
          <button
            type="button"
            onClick={() => setShowDeposit((v) => !v)}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {showDeposit ? 'Tutup Form Deposit' : 'Ajukan Deposit'}
          </button>
        </div>
      </div>

      {/* Multi-Bank Deposit Form */}
      {showDeposit && (
        <form
          onSubmit={handleDepositSubmit}
          className="bg-white border border-emerald-200 rounded-2xl p-5 sm:p-6 space-y-5 animate-fade-in"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">Ajukan Deposit Saldo</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pilih rekening tujuan transfer, kirim dana sesuai nominal, lalu unggah bukti transfer untuk diverifikasi Admin.
            </p>
          </div>

          {activeBanks.length === 0 ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
              Admin belum mengaktifkan rekening bank tujuan. Silakan hubungi Admin terlebih dahulu.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="text-xs font-medium text-slate-700">Pilih Rekening Tujuan Transfer *</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeBanks.map((b) => {
                  const selected = selectedBankId === b.id;
                  return (
                    <label
                      key={b.id}
                      className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                        selected
                          ? 'border-emerald-600 bg-emerald-50/60'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="bankSelect"
                        value={b.id}
                        checked={selected}
                        onChange={() => setSelectedBankId(b.id)}
                        className="mt-1 accent-emerald-600"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-sm text-slate-900">{b.bankName}</div>
                        <div className="font-mono text-xs text-blue-700 font-semibold tabular-nums mt-0.5">
                          {b.bankAccount}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate">a.n {b.bankHolder}</div>
                      </div>
                    </label>
                  );
                })}
              </div>

              {selectedBank && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    <div className="text-slate-500">Transfer tepat ke rekening:</div>
                    <div className="font-semibold text-slate-900">
                      {selectedBank.bankName} — <span className="font-mono tabular-nums">{selectedBank.bankAccount}</span> (a.n {selectedBank.bankHolder})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyAccount(selectedBank.bankAccount)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-medium hover:bg-slate-50"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Salin No. Rek
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5 min-w-0">
              <span className="block text-xs font-medium text-slate-600">Jumlah Deposit (IDR) *</span>
              <input
                type="number"
                inputMode="numeric"
                min="1000"
                max={LIMITS.MAX_DEPOSIT_IDR}
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="500000"
                required
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </label>
            <label className="block space-y-1.5 min-w-0">
              <span className="block text-xs font-medium text-slate-600">Metode Transfer</span>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as TxMethod)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm bg-white focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              >
                <option value="transfer">Transfer Bank</option>
                <option value="ewallet">E-Wallet</option>
                <option value="cash">Setor Tunai</option>
              </select>
            </label>
            <label className="block space-y-1.5 sm:col-span-2 min-w-0">
              <span className="block text-xs font-medium text-slate-600">Catatan Pengirim</span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Contoh: Transfer dari rekening BCA a.n Budi"
                maxLength={LIMITS.NOTE_MAX}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </label>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-600 block">Bukti Transfer (JPG/PNG/WebP, maks 5 MB) *</span>
            <label className="flex flex-col items-center justify-center p-6 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-emerald-500 cursor-pointer transition-colors text-center">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
              />
              {uploadingProof ? (
                <div className="flex items-center gap-2 text-sm text-slate-600">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Memproses &amp; mengompres bukti...</span>
                </div>
              ) : proof ? (
                <div className="space-y-2">
                  <img
                    src={proof.dataUrl}
                    alt="Pratinjau bukti transfer"
                    className="max-h-44 rounded-lg border border-slate-200 mx-auto"
                  />
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" />
                    Bukti siap dikirim · Klik untuk ganti foto
                  </div>
                </div>
              ) : (
                <>
                  <Upload className="w-7 h-7 text-slate-400 mb-2" />
                  <span className="text-sm font-medium text-slate-800">Pilih atau ambil foto bukti transfer</span>
                  <span className="text-xs text-slate-500 mt-0.5">Otomatis dikompres &amp; dibersihkan demi keamanan</span>
                </>
              )}
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={!selectedBank || !proof || !amount || submittingDeposit}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors disabled:opacity-50"
            >
              {submittingDeposit && <Loader2 className="w-4 h-4 animate-spin" />}
              {submittingDeposit ? 'Mengirim...' : 'Kirim Permintaan Deposit'}
            </button>
            <button
              type="button"
              onClick={() => setShowDeposit(false)}
              className="px-4 py-2.5 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Orders */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Pesanan Saya ({orders.length})</h2>
        {orders.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            Belum ada pesanan untuk akun Anda.
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((o) => (
              <OrderCard
                key={o.id}
                order={o}
                role="pembeli"
                businessName={businessName}
                supportPhone={supportPhone}
                onViewProof={(ord) => setViewProofOrder(ord)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Transactions */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Riwayat Saldo &amp; Deposit ({transactions.length})</h2>
        <TxTable
          transactions={transactions}
          isAdminView={false}
          businessName={businessName}
          onViewProof={(tx) => setViewProofTx(tx)}
        />
      </section>

      {viewProofOrder?.senderProofId && (
        <ProofViewerModal
          proofId={viewProofOrder.senderProofId}
          title={`Bukti Penyerahan — ${viewProofOrder.id}`}
          meta={`Penerima: ${viewProofOrder.customerName}`}
          onClose={() => setViewProofOrder(null)}
        />
      )}

      {viewProofTx?.proofId && (
        <ProofViewerModal
          proofId={viewProofTx.proofId}
          title={`Bukti Transfer — ${viewProofTx.userName}`}
          meta={`Jumlah: ${fmtIDR(viewProofTx.amount)}`}
          bankSnapshot={viewProofTx.bankSnapshot}
          onClose={() => setViewProofTx(null)}
        />
      )}
    </div>
  );
}
