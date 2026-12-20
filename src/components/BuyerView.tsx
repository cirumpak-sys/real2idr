import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Copy,
  Crosshair,
  ExternalLink,
  FileDown,
  Loader2,
  MapPin,
  MessageCircle,
  Plus,
  ShoppingBag,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import {
  LIMITS,
  type BankAccount,
  type CurrencyCode,
  type CustomerRecord,
  type GlobalSettings,
  type OrderRecord,
  type TransactionRecord,
  type TxMethod,
  type UserProfile,
} from '../types';
import {
  compressImageSecure,
  computeEquivalent,
  fmtIDR,
  fmtSAR,
  makeId,
  supportWaLink,
} from '../lib/format';
import { exportBuyerStatementPdf } from '../lib/pdf';
import {
  createOrderByBuyer,
  selfLinkBuyerProfile,
  submitMultiBankDepositRequest,
} from '../lib/services';
import { extractFriendlyError } from '../firebase';
import { useToast } from './ToastProvider';
import { OrderCard } from './OrderCard';
import { TxTable } from './TxTable';
import { ProofViewerModal } from './Modal';
import { CashSarBanner } from './CashSarBanner';
import { OrderChatModal } from './OrderChatModal';
import { LiveLocationModal } from './LiveLocationModal';
import { LocationPickerModal } from './LocationPickerModal';
import { OrderPaymentModal } from './OrderPaymentModal';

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
  const [activePanel, setActivePanel] = useState<'none' | 'order' | 'deposit'>('none');

  // Self-activation state (unlinked buyer)
  const [phoneInput, setPhoneInput] = useState(user.phone || '');
  const [nameInput, setNameInput] = useState(user.name || '');
  const [activating, setActivating] = useState(false);

  // Order form state (Pembeli)
  const [orderNominal, setOrderNominal] = useState('');
  const [orderCurrency, setOrderCurrency] = useState<CurrencyCode>('SAR');
  const [orderTujuan, setOrderTujuan] = useState('');
  const [hasOtherRecipient, setHasOtherRecipient] = useState(false);
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [destCoords, setDestCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [orderReservasi, setOrderReservasi] = useState('');
  const [orderOngkir, setOrderOngkir] = useState('');
  const [orderKeterangan, setOrderKeterangan] = useState('');
  const [orderTermDeposit, setOrderTermDeposit] = useState(false);
  const [orderTermDp, setOrderTermDp] = useState('');
  const [orderTermDue, setOrderTermDue] = useState('');
  const [orderTermNote, setOrderTermNote] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);

  // Multi-bank deposit form state
  const [selectedBanks, setSelectedBanks] = useState<string[]>([]);
  const [splitAmounts, setSplitAmounts] = useState<Record<string, string>>({});
  const [splitProofs, setSplitProofs] = useState<Record<string, { dataUrl: string; mimeType: 'image/jpeg' }>>({});
  const [uploadingBankId, setUploadingBankId] = useState<string | null>(null);
  const [method, setMethod] = useState<TxMethod>('transfer');
  const [note, setNote] = useState('');
  const [proof, setProof] = useState<{ dataUrl: string; mimeType: 'image/jpeg' } | null>(null);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [submittingDeposit, setSubmittingDeposit] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => makeId('DEP'));

  const [viewProofOrder, setViewProofOrder] = useState<OrderRecord | null>(null);
  const [viewProofTx, setViewProofTx] = useState<TransactionRecord | null>(null);
  const [chatOrder, setChatOrder] = useState<OrderRecord | null>(null);
  const [mapOrder, setMapOrder] = useState<OrderRecord | null>(null);
  const [payOrder, setPayOrder] = useState<OrderRecord | null>(null);

  const activeBanks = banks.filter((b) => b.active);
  const selectedBankList = activeBanks.filter((b) => selectedBanks.includes(b.id));
  const depositTotal = selectedBankList.reduce((sum, b) => {
    const val = Math.round(Number(splitAmounts[b.id] || 0));
    return sum + (Number.isFinite(val) && val > 0 ? val : 0);
  }, 0);
  const allSplitsHaveAmount =
    selectedBankList.length > 0 &&
    selectedBankList.every((b) => {
      const val = Math.round(Number(splitAmounts[b.id] || 0));
      return Number.isFinite(val) && val > 0;
    });
  const hasAnyProof = Boolean(proof) || selectedBankList.some((b) => Boolean(splitProofs[b.id]));
  const pendingDeposits = transactions.filter(
    (t) => (t.type === 'deposit' || t.type === 'order_payment') && t.status === 'pending'
  );
  const pendingTotal = pendingDeposits.reduce((s, t) => s + Number(t.amount || 0), 0);
  const pendingPaymentByOrder = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of transactions) {
      if (t.type === 'order_payment' && t.status === 'pending' && t.orderId) {
        map.set(t.orderId, (map.get(t.orderId) || 0) + Number(t.amount || 0));
      }
    }
    return map;
  }, [transactions]);
  const activeOrders = orders.filter((o) => o.status !== 'completed' && o.status !== 'cancelled');
  const defaultKurs = Number(settings?.defaultKurs || 4865);

  const orderEq = useMemo(
    () => computeEquivalent(Number(orderNominal), orderCurrency, defaultKurs),
    [orderNominal, orderCurrency, defaultKurs]
  );

  const handleSelfActivate = async (e: FormEvent) => {
    e.preventDefault();
    if (activating) return;
    setActivating(true);
    try {
      await selfLinkBuyerProfile(user, nameInput, phoneInput);
      onProfileUpdated(nameInput.trim(), phoneInput.trim());
      notify('Akun pembeli aktif! Anda sekarang dapat memesan, mengajukan deposit, dan melacak pesanan.', 'success');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setActivating(false);
    }
  };

  const handleQuickGps = () => {
    if (!navigator.geolocation) {
      notify('Perangkat / browser ini tidak mendukung GPS.', 'error');
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setDestCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setGpsBusy(false);
        notify('Titik GPS lokasi pengantaran berhasil ditambahkan.', 'success');
      },
      (err) => {
        setGpsBusy(false);
        if (err.code === err.PERMISSION_DENIED) {
          notify('Izin lokasi ditolak. Pilih titik lokasi langsung lewat tombol Pilih di Peta.', 'error');
        } else {
          notify('Gagal membaca GPS. Silakan pilih titik langsung di peta.', 'error');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
    );
  };

  const handleCreateOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (!customer || submittingOrder) return;
    setSubmittingOrder(true);
    try {
      const orderId = await createOrderByBuyer(
        user,
        customer,
        {
          nominal: Number(orderNominal),
          currency: orderCurrency,
          tujuan: orderTujuan,
          recipientName: hasOtherRecipient ? recipientName : '',
          recipientPhone: hasOtherRecipient ? recipientPhone : '',
          destinationLat: destCoords?.lat ?? null,
          destinationLng: destCoords?.lng ?? null,
          reservasi: orderReservasi,
          ongkir: orderOngkir,
          keterangan: orderKeterangan,
          isTermDeposit: orderTermDeposit,
          termDepositAmountIdr: orderTermDeposit ? Number(orderTermDp || 0) : 0,
          termDepositDueDate: orderTermDeposit ? orderTermDue : '',
          termDepositNote: orderTermDeposit ? orderTermNote : '',
        },
        defaultKurs,
        typeof settings?.costKurs === 'number' ? settings.costKurs : null
      );
      notify(`Pesanan ${orderId} berhasil dibuat! Menunggu disiapkan oleh PIC / Agen.`, 'success');
      setOrderNominal('');
      setOrderTujuan('');
      setHasOtherRecipient(false);
      setRecipientName('');
      setRecipientPhone('');
      setDestCoords(null);
      setOrderReservasi('');
      setOrderOngkir('');
      setOrderKeterangan('');
      setOrderTermDeposit(false);
      setOrderTermDp('');
      setOrderTermDue('');
      setOrderTermNote('');
      setActivePanel('none');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const toggleBankSelection = (bankId: string) => {
    setSelectedBanks((prev) => {
      if (prev.includes(bankId)) {
        return prev.filter((id) => id !== bankId);
      }
      if (prev.length >= 5) {
        notify('Maksimal 5 rekening tujuan dalam satu permintaan deposit.', 'info');
        return prev;
      }
      return [...prev, bankId];
    });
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

  const handleSplitFileChange = async (bankId: string, file: File | undefined) => {
    if (!file) return;
    setUploadingBankId(bankId);
    try {
      const compressed = await compressImageSecure(file);
      setSplitProofs((prev) => ({ ...prev, [bankId]: compressed }));
      notify('Bukti transfer untuk rekening ini siap dikirim.', 'success');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setUploadingBankId(null);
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
    if (!customer || selectedBankList.length === 0 || !allSplitsHaveAmount || !hasAnyProof || submittingDeposit) return;
    setSubmittingDeposit(true);
    try {
      const splitsPayload = selectedBankList.map((bank) => ({
        bank,
        amount: Math.round(Number(splitAmounts[bank.id] || 0)),
        proof: splitProofs[bank.id] || null,
      }));
      await submitMultiBankDepositRequest(
        user,
        customer,
        splitsPayload,
        method,
        note,
        proof,
        idempotencyKey
      );
      notify(
        selectedBankList.length > 1
          ? `Permintaan deposit ${fmtIDR(depositTotal)} ke ${selectedBankList.length} rekening berhasil dikirim.`
          : `Permintaan deposit ${fmtIDR(depositTotal)} dikirim ke ${selectedBankList[0].bankName} · ${selectedBankList[0].bankAccount}.`,
        'success'
      );
      setSelectedBanks([]);
      setSplitAmounts({});
      setSplitProofs({});
      setNote('');
      setProof(null);
      setActivePanel('none');
      setIdempotencyKey(makeId('DEP'));
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSubmittingDeposit(false);
    }
  };

  // Unlinked Buyer Self-Activation Screen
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
              <h1 className="text-lg font-bold text-slate-900">Aktifkan Akun Pembeli</h1>
              <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                Konfirmasi nama lengkap dan nomor WhatsApp aktif Anda untuk langsung mulai memesan, membuat deposit, dan melacak pesanan.
              </p>
            </div>
          </div>

          <form onSubmit={handleSelfActivate} className="space-y-4 pt-4 border-t border-slate-100">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="block text-xs font-medium text-slate-600">Nama Lengkap *</span>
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
                <span className="block text-xs font-medium text-slate-600">Nomor WhatsApp Aktif *</span>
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
                disabled={activating}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60"
              >
                {activating && <Loader2 className="w-4 h-4 animate-spin" />}
                {activating ? 'Mengaktifkan...' : 'Aktifkan Akun Pembeli'}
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

      {/* Buyer Operational Header (No Balance Displayed per user request) */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-emerald-400 font-medium">Portal Pembeli</div>
          <div className="text-2xl sm:text-3xl font-bold mt-1 tracking-tight">
            {customer.name}
          </div>
          <div className="text-xs text-slate-300 mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5">
            <span className="font-mono tabular-nums">WA {customer.phone}</span>
            {activeOrders.length > 0 && (
              <span className="text-blue-300 font-medium">· {activeOrders.length} pesanan aktif</span>
            )}
            {pendingDeposits.length > 0 && (
              <span className="text-amber-400 font-medium">
                · {pendingDeposits.length} pembayaran/deposit menunggu ({fmtIDR(pendingTotal)})
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActivePanel((p) => (p === 'order' ? 'none' : 'order'))}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 transition-colors whitespace-nowrap"
          >
            <ShoppingBag className="w-4 h-4" />
            {activePanel === 'order' ? 'Tutup Form Pesan' : 'Buat Pesanan'}
          </button>
          <button
            type="button"
            onClick={() => setActivePanel((p) => (p === 'deposit' ? 'none' : 'deposit'))}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {activePanel === 'deposit' ? 'Tutup Deposit' : 'Ajukan Deposit'}
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await exportBuyerStatementPdf(customer, orders, transactions, businessName || 'Hamra Exchange');
                notify('Laporan riwayat pesanan & deposit PDF diunduh.', 'success');
              } catch {
                notify('Gagal membuat file PDF.', 'error');
              }
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-white bg-slate-800 border border-slate-700 rounded-xl hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            PDF
          </button>
          <a
            href={supportWaLink(
              supportPhone,
              `Halo Admin / PIC / Agen Hamra Exchange, saya ${customer.name} (WA ${customer.phone}) ingin konfirmasi pesanan / deposit.`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-emerald-300 bg-slate-800 border border-slate-700 rounded-xl hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-4 h-4" />
            WhatsApp
          </a>
        </div>
      </div>

      {/* Buyer Order Form */}
      {activePanel === 'order' && (
        <form
          onSubmit={handleCreateOrder}
          className="bg-white border border-blue-200 rounded-2xl p-5 sm:p-6 space-y-4 animate-fade-in"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">Buat Pesanan Baru</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Menggunakan rate aktif <strong>{fmtIDR(defaultKurs)} / 1 SAR</strong>. Pesanan akan langsung diteruskan ke PIC / Agen untuk disiapkan dan ditugaskan ke pengirim.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5 min-w-0">
              <label htmlFor="buyer-order-nominal" className="block text-xs font-medium text-slate-600">
                Nominal &amp; Mata Uang *
              </label>
              <div className="grid grid-cols-[minmax(0,1fr)_5.75rem] gap-2">
                <input
                  id="buyer-order-nominal"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  max={LIMITS.MAX_AMOUNT_IDR}
                  step="any"
                  value={orderNominal}
                  onChange={(e) => setOrderNominal(e.target.value)}
                  placeholder="Contoh: 1000"
                  required
                  className="h-10 px-3 rounded-lg bg-white border border-slate-300 text-base sm:text-sm font-mono tabular-nums w-full min-w-0 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
                <select
                  aria-label="Mata Uang"
                  value={orderCurrency}
                  onChange={(e) => setOrderCurrency(e.target.value as CurrencyCode)}
                  className="h-10 px-2.5 rounded-lg bg-white border border-slate-300 text-base sm:text-sm font-semibold w-full focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                >
                  <option value="SAR">SAR</option>
                  <option value="IDR">IDR</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5 min-w-0">
              <div className="text-xs font-medium text-slate-600">Kurs Aktif (IDR / 1 SAR)</div>
              <div className="h-10 px-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center text-sm font-mono font-semibold text-slate-800 tabular-nums">
                {fmtIDR(defaultKurs)}
              </div>
            </div>

            <div className="space-y-1.5 min-w-0">
              <div className="text-xs font-medium text-slate-600">Estimasi Konversi</div>
              <div className="h-10 px-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-sm font-mono tabular-nums min-w-0">
                <span className="text-xs text-slate-500 whitespace-nowrap">
                  {orderCurrency === 'SAR' ? 'Setara IDR' : 'Setara SAR'}
                </span>
                <span className="font-semibold text-slate-900 truncate">
                  {orderEq.idr > 0 ? (orderCurrency === 'SAR' ? fmtIDR(orderEq.idr) : fmtSAR(orderEq.sar)) : '—'}
                </span>
              </div>
            </div>

            <label className="block space-y-1.5 sm:col-span-2 lg:col-span-2 min-w-0">
              <span className="block text-xs font-medium text-slate-600">Tempat / Alamat Pengantaran *</span>
              <input
                type="text"
                value={orderTujuan}
                onChange={(e) => setOrderTujuan(e.target.value)}
                placeholder="Contoh: Hotel Hilton Makkah, Kamar 402 / Kantor"
                maxLength={LIMITS.TUJUAN_MAX}
                required
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>

            <label className="block space-y-1.5 min-w-0">
              <span className="block text-xs font-medium text-slate-600">Reservasi (Opsional)</span>
              <input
                type="text"
                value={orderReservasi}
                onChange={(e) => setOrderReservasi(e.target.value)}
                placeholder="Kode / nama penerima"
                maxLength={LIMITS.RESERVASI_MAX}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>

            <label className="block space-y-1.5 sm:col-span-2 lg:col-span-3 min-w-0">
              <span className="block text-xs font-medium text-slate-600">Catatan Tambahan (Opsional)</span>
              <input
                type="text"
                value={orderKeterangan}
                onChange={(e) => setOrderKeterangan(e.target.value)}
                placeholder="Waktu pengantaran atau permintaan khusus..."
                maxLength={LIMITS.KETERANGAN_MAX}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>
          </div>

          {/* Google Maps Location Pin Picker */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <MapPin className="w-4 h-4 text-rose-600" />
                Titik Lokasi Google Maps (Opsional tapi disarankan)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowLocationPicker(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition-colors"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  {destCoords ? 'Ubah Titik Peta' : 'Pilih Titik di Peta'}
                </button>
                <button
                  type="button"
                  disabled={gpsBusy}
                  onClick={handleQuickGps}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-50 disabled:opacity-60"
                >
                  {gpsBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5" />}
                  Gunakan GPS Saat Ini
                </button>
              </div>
            </div>

            {destCoords ? (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-rose-200 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="font-mono text-slate-800 tabular-nums">
                    {destCoords.lat.toFixed(6)}, {destCoords.lng.toFixed(6)}
                  </span>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${destCoords.lat},${destCoords.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 font-medium hover:underline"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Buka Maps
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => setDestCoords(null)}
                  className="text-rose-700 hover:underline font-medium"
                >
                  Hapus Titik
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                Sematkan titik lokasi pengantaran agar kurir bisa langsung navigasi via Google Maps.
              </p>
            )}
          </div>

          {/* Optional Other Recipient */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={hasOtherRecipient}
                onChange={(e) => setHasOtherRecipient(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-blue-600 rounded"
              />
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-900">
                  <UserPlus className="w-4 h-4 text-blue-700" />
                  Kirim ke Penerima Lain (Opsional)
                </div>
                <div className="text-xs text-slate-500">
                  Aktifkan jika pesanan diterima oleh orang lain selain Anda ({customer.name}).
                </div>
              </div>
            </label>
            {hasOtherRecipient && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="block space-y-1 min-w-0">
                  <span className="block text-xs font-medium text-slate-600">Nama Penerima *</span>
                  <input
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Contoh: Ust. Ahmad / Keluarga"
                    maxLength={LIMITS.NAME_MAX}
                    required={hasOtherRecipient}
                    className="w-full h-10 px-3 rounded-lg bg-white border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </label>
                <label className="block space-y-1 min-w-0">
                  <span className="block text-xs font-medium text-slate-600">No. WhatsApp Penerima (Opsional)</span>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={recipientPhone}
                    onChange={(e) => setRecipientPhone(e.target.value)}
                    placeholder="08xxxxxxxxxx / 9665xxxxxxxx"
                    maxLength={22}
                    className="w-full h-10 px-3 rounded-lg bg-white border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Optional Term Deposit Request */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={orderTermDeposit}
                onChange={(e) => setOrderTermDeposit(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-blue-600 rounded"
              />
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-900">
                  <CalendarClock className="w-4 h-4 text-blue-700" />
                  Ajukan Deposit Berjangka / Sesuai Kesepakatan
                </div>
                <div className="text-xs text-slate-500">
                  Centang jika ingin menyepakati skema DP atau jadwal pelunasan dengan PIC / Agen.
                </div>
              </div>
            </label>
            {orderTermDeposit && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <label className="block space-y-1 min-w-0">
                  <span className="block text-xs font-medium text-slate-600">Rencana DP Awal (IDR)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max={LIMITS.MAX_AMOUNT_IDR}
                    step="1"
                    value={orderTermDp}
                    onChange={(e) => setOrderTermDp(e.target.value)}
                    placeholder="Contoh: 2000000"
                    className="w-full h-10 px-3 rounded-lg bg-white border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </label>
                <label className="block space-y-1 min-w-0">
                  <span className="block text-xs font-medium text-slate-600">Usulan Jatuh Tempo</span>
                  <input
                    type="date"
                    value={orderTermDue}
                    onChange={(e) => setOrderTermDue(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-white border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </label>
                <label className="block space-y-1 min-w-0">
                  <span className="block text-xs font-medium text-slate-600">Catatan Kesepakatan</span>
                  <input
                    type="text"
                    value={orderTermNote}
                    onChange={(e) => setOrderTermNote(e.target.value)}
                    placeholder="Contoh: Pelunasan sebelum keberangkatan"
                    maxLength={300}
                    className="w-full h-10 px-3 rounded-lg bg-white border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={submittingOrder || !orderNominal || !orderTujuan.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
            >
              {submittingOrder && <Loader2 className="w-4 h-4 animate-spin" />}
              {submittingOrder ? 'Mengirim Pesanan...' : 'Kirim Pesanan'}
            </button>
            <button
              type="button"
              onClick={() => setActivePanel('none')}
              className="px-4 py-2.5 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Multi-Bank Deposit Form */}
      {activePanel === 'deposit' && (
        <form
          onSubmit={handleDepositSubmit}
          className="bg-white border border-emerald-200 rounded-2xl p-5 sm:p-6 space-y-5 animate-fade-in"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">Ajukan Deposit Pembayaran</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Anda dapat memilih <strong>1 atau lebih rekening tujuan</strong> (maksimal 5 rekening) dalam satu pengajuan deposit, lalu unggah bukti transfer untuk diverifikasi Admin.
            </p>
          </div>

          {activeBanks.length === 0 ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
              Admin belum mengaktifkan rekening bank tujuan. Silakan hubungi Admin terlebih dahulu.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-medium text-slate-700">
                  Pilih Rekening Tujuan Transfer (bisa pilih lebih dari 1) *
                </div>
                {selectedBankList.length > 0 && (
                  <span className="text-xs font-semibold text-emerald-700">
                    {selectedBankList.length} rekening dipilih
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeBanks.map((b) => {
                  const selected = selectedBanks.includes(b.id);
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
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleBankSelection(b.id)}
                        className="mt-1 w-4 h-4 accent-emerald-600 rounded"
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

              {selectedBankList.length > 0 && (
                <div className="space-y-3">
                  <div className="text-xs font-medium text-slate-700">
                    Rincian Nominal per Rekening
                  </div>
                  {selectedBankList.map((bank) => {
                    const bankProof = splitProofs[bank.id] || null;
                    const isUploadingThis = uploadingBankId === bank.id;
                    return (
                      <div
                        key={bank.id}
                        className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900">
                              {bank.bankName} — <span className="font-mono tabular-nums text-blue-700">{bank.bankAccount}</span>
                            </div>
                            <div className="text-[11px] text-slate-500">a.n {bank.bankHolder}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleCopyAccount(bank.bankAccount)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              Salin
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleBankSelection(bank.id)}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-rose-700 hover:border-rose-200"
                              aria-label={`Hapus ${bank.bankName}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                          <label className="block space-y-1 min-w-0">
                            <span className="block text-xs font-medium text-slate-600">
                              Nominal ke {bank.bankName} (IDR) *
                            </span>
                            <input
                              type="number"
                              inputMode="numeric"
                              min="1000"
                              max={LIMITS.MAX_DEPOSIT_IDR}
                              step="1"
                              value={splitAmounts[bank.id] || ''}
                              onChange={(e) =>
                                setSplitAmounts((prev) => ({ ...prev, [bank.id]: e.target.value }))
                              }
                              placeholder="Contoh: 500000"
                              required
                              className="w-full h-10 px-3 rounded-lg bg-white border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                            />
                          </label>

                          {selectedBankList.length > 1 && (
                            <div className="space-y-1">
                              <span className="block text-xs font-medium text-slate-600">
                                Bukti Rekening Ini (Opsional)
                              </span>
                              <div className="flex items-center gap-2">
                                <label className="flex-1 h-10 px-3 rounded-lg border border-dashed border-slate-300 bg-white hover:border-emerald-500 cursor-pointer flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700 transition-colors">
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    className="hidden"
                                    onChange={(e) => handleSplitFileChange(bank.id, e.target.files?.[0])}
                                  />
                                  {isUploadingThis ? (
                                    <>
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      Memproses...
                                    </>
                                  ) : bankProof ? (
                                    <span className="inline-flex items-center gap-1.5 text-emerald-700">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Bukti siap · Ganti
                                    </span>
                                  ) : (
                                    <>
                                      <Upload className="w-3.5 h-3.5 text-slate-400" />
                                      Unggah bukti bank ini
                                    </>
                                  )}
                                </label>
                                {bankProof && (
                                  <img
                                    src={bankProof.dataUrl}
                                    alt={`Bukti ${bank.bankName}`}
                                    className="h-10 w-10 rounded-lg border border-slate-200 object-cover shrink-0"
                                  />
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-emerald-900">
                      Total Deposit Gabungan ({selectedBankList.length} Rekening)
                    </span>
                    <span className="text-base font-bold font-mono tabular-nums text-emerald-800">
                      {fmtIDR(depositTotal)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
            <label className="block space-y-1.5 min-w-0">
              <span className="block text-xs font-medium text-slate-600">Catatan Pengirim</span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Contoh: Transfer dari rekening a.n Budi"
                maxLength={LIMITS.NOTE_MAX}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </label>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-600 block">
              {selectedBankList.length > 1
                ? 'Bukti Transfer Utama / Gabungan (JPG/PNG/WebP, opsional jika tiap rekening sudah diunggah)'
                : 'Bukti Transfer (JPG/PNG/WebP, maks 5 MB) *'}
            </span>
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
              disabled={selectedBankList.length === 0 || !allSplitsHaveAmount || !hasAnyProof || submittingDeposit}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors disabled:opacity-50"
            >
              {submittingDeposit && <Loader2 className="w-4 h-4 animate-spin" />}
              {submittingDeposit
                ? 'Mengirim...'
                : depositTotal > 0
                  ? `Kirim Deposit (${fmtIDR(depositTotal)})`
                  : 'Kirim Permintaan Deposit'}
            </button>
            <button
              type="button"
              onClick={() => setActivePanel('none')}
              className="px-4 py-2.5 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Track Orders */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">Lacak Pesanan Saya ({orders.length})</h2>
          {orders.length === 0 && (
            <button
              type="button"
              onClick={() => setActivePanel('order')}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              + Buat pesanan pertama
            </button>
          )}
        </div>
        {orders.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            Belum ada pesanan. Klik <strong>Buat Pesanan</strong> di atas untuk memesan SAR/IDR.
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
                pendingPaymentTotalIdr={pendingPaymentByOrder.get(o.id) || 0}
                onPayOrder={(ord) => setPayOrder(ord)}
                onViewProof={(ord) => setViewProofOrder(ord)}
                onOpenChat={(ord) => setChatOrder(ord)}
                onOpenLiveLocation={(ord) => setMapOrder(ord)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Transactions */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Riwayat Deposit &amp; Pembayaran ({transactions.length})</h2>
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

      {viewProofTx && (() => {
        const firstProofId =
          viewProofTx.proofId || viewProofTx.bankSplits?.find((s) => Boolean(s.proofId))?.proofId || null;
        if (!firstProofId) return null;
        return (
          <ProofViewerModal
            proofId={firstProofId}
            title={`Bukti Transfer — ${viewProofTx.userName}`}
            meta={`Jumlah: ${fmtIDR(viewProofTx.amount)}`}
            bankSnapshot={viewProofTx.bankSnapshot}
            bankSplits={viewProofTx.bankSplits}
            onClose={() => setViewProofTx(null)}
          />
        );
      })()}
      {chatOrder && (
        <OrderChatModal
          order={chatOrder}
          user={user}
          initialChannel="delivery"
          onClose={() => setChatOrder(null)}
          onOpenLiveLocation={
            chatOrder.senderId
              ? () => {
                  const ord = chatOrder;
                  setChatOrder(null);
                  setMapOrder(ord);
                }
              : undefined
          }
        />
      )}

      {mapOrder && (
        <LiveLocationModal
          order={mapOrder}
          user={user}
          onClose={() => setMapOrder(null)}
          onOpenChat={() => {
            const ord = mapOrder;
            setMapOrder(null);
            setChatOrder(ord);
          }}
        />
      )}

      {showLocationPicker && (
        <LocationPickerModal
          initialLat={destCoords?.lat ?? null}
          initialLng={destCoords?.lng ?? null}
          destinationText={orderTujuan}
          onConfirm={(coords) => {
            setDestCoords(coords);
            setShowLocationPicker(false);
            notify('Titik lokasi Google Maps berhasil dipilih.', 'success');
          }}
          onClose={() => setShowLocationPicker(false)}
        />
      )}
      {payOrder && customer && (
        <OrderPaymentModal
          buyer={user}
          customer={customer}
          order={payOrder}
          banks={banks}
          onClose={() => setPayOrder(null)}
        />
      )}
    </div>
  );
}
