import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileDown,
  MapPin,
  MessageCircle,
  MessageSquare,
  Package,
  Pencil,
  Truck,
  User,
  XCircle,
} from 'lucide-react';
import {
  LIMITS,
  ORDER_TRANSITIONS,
  STATUS_META,
  TERM_DEPOSIT_STATUS_META,
  type OrderRecord,
  type OrderStatus,
  type StaffDirectoryEntry,
  type TermDepositStatus,
  type TransferStatus,
  type UserRole,
} from '../types';
import {
  buildAdminOrderNotification,
  buildBuyerMessage,
  buildBuyerReply,
  buildPaymentBanksMessage,
  buildSenderMessage,
  buildSenderReply,
  fmtIDR,
  fmtNum,
  fmtSAR,
  waLink,
} from '../lib/format';
import type { TermDepositInput } from '../lib/services';
import { OrderStatusBadge, PaymentStatusLabel } from './StatusBadge';
import { useToast } from './ToastProvider';
import { exportOrderPdf } from '../lib/pdf';

interface OrderCardProps {
  order: OrderRecord;
  role: UserRole;
  staffList?: StaffDirectoryEntry[];
  cashSarBalance?: number;
  onChangeStatus?: (order: OrderRecord, status: OrderStatus) => Promise<void>;
  onAssignSender?: (order: OrderRecord, sender: StaffDirectoryEntry) => Promise<void>;
  onUpdateTermDeposit?: (order: OrderRecord, input: TermDepositInput) => Promise<void>;
  onOpenSenderProofUpload?: (order: OrderRecord) => void;
  onViewProof?: (order: OrderRecord) => void;
  onOpenChat?: (order: OrderRecord) => void;
  onOpenLiveLocation?: (order: OrderRecord) => void;
  onOpenAddStaff?: (defaultRole: 'sales' | 'pengirim') => void;
  onAssignPaymentBanks?: (order: OrderRecord) => void;
  onPayOrder?: (order: OrderRecord) => void;
  pendingPaymentTotalIdr?: number;
  businessName?: string;
  supportPhone?: string;
  onUpdateSalesNotes?: (
    order: OrderRecord,
    fields: { tujuan: string; reservasi: string; ongkir: string; keterangan: string }
  ) => Promise<void>;
}

const TRACK_STEPS: { key: OrderStatus; label: string }[] = [
  { key: 'pending', label: 'Menunggu' },
  { key: 'processing', label: 'Diproses' },
  { key: 'sent', label: 'Terkirim' },
  { key: 'completed', label: 'Selesai' },
];

function OrderTrackingStepper({ status }: { status: OrderStatus }) {
  if (status === 'cancelled') {
    return (
      <div className="my-3 flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
        <XCircle className="w-4 h-4 shrink-0" />
        <span>Pesanan dibatalkan. Jika sudah ada pembayaran terverifikasi / saldo, dana dikembalikan otomatis ke saldo.</span>
      </div>
    );
  }
  const activeIdx = TRACK_STEPS.findIndex((s) => s.key === status);
  return (
    <div className="my-3 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
      <div className="grid grid-cols-4 gap-1.5">
        {TRACK_STEPS.map((step, idx) => {
          const done = idx <= activeIdx;
          const isCurrent = idx === activeIdx;
          return (
            <div key={step.key} className="flex flex-col items-center text-center min-w-0">
              <div className="w-full flex items-center">
                <div
                  className={`h-1 flex-1 rounded-full ${
                    idx === 0 ? 'bg-transparent' : idx <= activeIdx ? 'bg-emerald-500' : 'bg-slate-200'
                  }`}
                />
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border text-[10px] font-bold ${
                    done
                      ? isCurrent
                        ? 'bg-emerald-600 border-emerald-600 text-white ring-4 ring-emerald-100'
                        : 'bg-emerald-500 border-emerald-500 text-white'
                      : 'bg-white border-slate-300 text-slate-400'
                  }`}
                >
                  {done ? <Check className="w-3 h-3" /> : idx + 1}
                </div>
                <div
                  className={`h-1 flex-1 rounded-full ${
                    idx === TRACK_STEPS.length - 1
                      ? 'bg-transparent'
                      : idx < activeIdx
                        ? 'bg-emerald-500'
                        : 'bg-slate-200'
                  }`}
                />
              </div>
              <span
                className={`mt-1.5 text-[11px] truncate max-w-full ${
                  done ? 'font-semibold text-slate-900' : 'text-slate-400'
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function OrderCard({
  order,
  role,
  staffList = [],
  cashSarBalance,
  onChangeStatus,
  onAssignSender,
  onUpdateTermDeposit,
  onOpenSenderProofUpload,
  onViewProof,
  onOpenChat,
  onOpenLiveLocation,
  onOpenAddStaff,
  onAssignPaymentBanks,
  onPayOrder,
  pendingPaymentTotalIdr = 0,
  businessName,
  supportPhone,
  onUpdateSalesNotes,
}: OrderCardProps) {
  const { notify } = useToast();
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [noteTujuan, setNoteTujuan] = useState(order.tujuan);
  const [noteReservasi, setNoteReservasi] = useState(order.reservasi);
  const [noteOngkir, setNoteOngkir] = useState(order.ongkir);
  const [noteKeterangan, setNoteKeterangan] = useState(order.keterangan);

  // Deposit Berjangka inline editor (PIC / Agen & Admin)
  const [editingTerm, setEditingTerm] = useState(false);
  const [termEnabled, setTermEnabled] = useState(Boolean(order.isTermDeposit));
  const [termAmount, setTermAmount] = useState(String(order.termDepositAmountIdr || ''));
  const [termDueDate, setTermDueDate] = useState(order.termDepositDueDate || '');
  const [termNote, setTermNote] = useState(order.termDepositNote || '');
  const [termStatus, setTermStatus] = useState<TermDepositStatus>(order.termDepositStatus || 'active');
  const [termTransfer, setTermTransfer] = useState<TransferStatus>(order.statusTransfer || 'dp');

  const senderOptions = staffList.filter((s) => s.active && s.role === 'pengirim');
  const allowedNext = ORDER_TRANSITIONS[order.status] || [];

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      notify('Format pesan disalin ke clipboard.', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      notify('Gagal menyalin pesan.', 'error');
    }
  };

  const handleDownloadPdf = async (mode: 'nota' | 'surat_jalan') => {
    try {
      await exportOrderPdf(order, mode, businessName || 'Hamra Exchange');
      notify(mode === 'surat_jalan' ? 'Surat Jalan PDF diunduh.' : 'Nota Pesanan PDF diunduh.', 'success');
    } catch {
      notify('Gagal membuat file PDF.', 'error');
    }
  };

  const handleStatusChange = async (next: OrderStatus) => {
    if (!onChangeStatus || next === order.status) return;
    setBusy(true);
    try {
      await onChangeStatus(order, next);
    } finally {
      setBusy(false);
    }
  };

  const handleSenderChange = async (uid: string) => {
    if (!onAssignSender || !uid) return;
    const sender = senderOptions.find((s) => s.uid === uid);
    if (!sender) return;
    setBusy(true);
    try {
      await onAssignSender(order, sender);
    } finally {
      setBusy(false);
    }
  };

  const handleOpenEditNotes = () => {
    setNoteTujuan(order.tujuan || '');
    setNoteReservasi(order.reservasi || '');
    setNoteOngkir(order.ongkir || '');
    setNoteKeterangan(order.keterangan || '');
    setEditingTerm(false);
    setEditingNotes(true);
  };

  const handleSaveNotes = async (e: FormEvent) => {
    e.preventDefault();
    if (!onUpdateSalesNotes) return;
    setBusy(true);
    try {
      await onUpdateSalesNotes(order, {
        tujuan: noteTujuan,
        reservasi: noteReservasi,
        ongkir: noteOngkir,
        keterangan: noteKeterangan,
      });
      setEditingNotes(false);
    } finally {
      setBusy(false);
    }
  };

  const handleOpenTermEditor = () => {
    setTermEnabled(Boolean(order.isTermDeposit));
    setTermAmount(order.termDepositAmountIdr ? String(order.termDepositAmountIdr) : '');
    setTermDueDate(order.termDepositDueDate || '');
    setTermNote(order.termDepositNote || '');
    setTermStatus(
      order.termDepositStatus && order.termDepositStatus !== 'none' ? order.termDepositStatus : 'active'
    );
    setTermTransfer(order.statusTransfer || 'dp');
    setEditingNotes(false);
    setEditingTerm(true);
  };

  const handleSaveTerm = async (e: FormEvent) => {
    e.preventDefault();
    if (!onUpdateTermDeposit) return;
    setBusy(true);
    try {
      await onUpdateTermDeposit(order, {
        isTermDeposit: termEnabled,
        termDepositAmountIdr: termEnabled ? Number(termAmount || 0) : 0,
        termDepositDueDate: termEnabled ? termDueDate : '',
        termDepositNote: termEnabled ? termNote : '',
        termDepositStatus: termEnabled ? termStatus : 'none',
        statusTransfer: termEnabled ? termTransfer : order.statusTransfer,
      });
      setEditingTerm(false);
    } finally {
      setBusy(false);
    }
  };

  // STRICT PRIVACY VIEW FOR PENGIRIM (KURIR)
  // Only shows: Order ID, status, jumlah pesanan, tempat pengantaran, delivery notes, and proof upload action.
  if (role === 'pengirim') {
    const destName = order.recipientName || order.customerName;
    const destPhone = order.recipientPhone || order.buyerPhone;
    const hasDestPin =
      typeof order.destinationLat === 'number' && typeof order.destinationLng === 'number';
    const destMapsHref = hasDestPin
      ? `https://www.google.com/maps/dir/?api=1&destination=${order.destinationLat},${order.destinationLng}`
      : order.destinationMapsUrl || null;
    const senderConfirmWa = waLink(
      order.salesPhone || supportPhone,
      buildSenderReply(order)
    );
    const recipientWa = waLink(
      destPhone,
      `Halo ${destName}, saya ${order.senderName || 'Pengirim'} dari Hamra Exchange akan mengantar pesanan *${order.id}* (${fmtNum(order.nominal)} ${order.currency}) ke ${order.tujuan || 'lokasi tujuan'}.`
    );
    const copyMsg = buildSenderReply(order);

    return (
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 transition-colors hover:border-slate-300 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
              {order.id}
            </span>
            <OrderStatusBadge status={order.status} />
          </div>
          <span className="text-xs text-slate-500">{order.date}</span>
        </div>

        {/* Highlight ONLY: Jumlah Pesanan & Tempat Pengantaran */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <Package className="w-3.5 h-3.5" />
              Jumlah Pesanan
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
              {fmtNum(order.nominal)} {order.currency}
            </div>
            <div className="mt-0.5 text-xs text-slate-600">
              Penerima: <strong className="text-slate-900">{destName}</strong>
              {destPhone && <span className="font-mono text-[11px] text-slate-500 ml-1">({destPhone})</span>}
            </div>
          </div>

          <div className="rounded-xl bg-blue-50/60 border border-blue-200/80 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-blue-700">
              <MapPin className="w-3.5 h-3.5" />
              Tempat Pengantaran
            </div>
            <div className="mt-1 text-sm font-semibold text-slate-900 break-words">
              {order.tujuan || 'Konfirmasi lokasi ke Admin'}
            </div>
            {destMapsHref && (
              <a
                href={destMapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 hover:underline"
              >
                <ExternalLink className="w-3 h-3" />
                Buka Titik Tujuan (Google Maps)
              </a>
            )}
            {(order.reservasi || order.ongkir) && (
              <div className="mt-1 text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                {order.reservasi && <span>Reservasi: <strong>{order.reservasi}</strong></span>}
                {order.ongkir && <span>Ongkir: <strong>{order.ongkir}</strong></span>}
              </div>
            )}
          </div>
        </div>

        {order.keterangan && (
          <div className="text-xs text-slate-600">
            Catatan pengantaran: <strong className="text-slate-800">{order.keterangan}</strong>
          </div>
        )}

        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
          {order.status === 'processing' && !order.hasSenderProof && onOpenSenderProofUpload && (
            <button
              type="button"
              onClick={() => onOpenSenderProofUpload(order)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5" />
              Unggah Bukti &amp; Tandai Terkirim
            </button>
          )}

          {order.hasSenderProof && order.senderProofId && onViewProof && (
            <button
              type="button"
              onClick={() => onViewProof(order)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5" />
              Lihat Bukti Penyerahan
            </button>
          )}

          {onOpenLiveLocation && (order.status === 'processing' || order.status === 'sent') && (
            <button
              type="button"
              onClick={() => onOpenLiveLocation(order)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5" />
              Live Lokasi
            </button>
          )}

          {onOpenChat && (
            <button
              type="button"
              onClick={() => onOpenChat(order)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Chat
            </button>
          )}

          {recipientWa && (
            <a
              href={recipientWa}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Hubungi Penerima
            </a>
          )}

          {senderConfirmWa && (
            <a
              href={senderConfirmWa}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Konfirmasi Admin
            </a>
          )}

          <button
            type="button"
            onClick={() => handleDownloadPdf('surat_jalan')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            Surat Jalan PDF
          </button>

          <button
            type="button"
            onClick={() => handleCopy(copyMsg)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Disalin' : 'Salin Format'}
          </button>
        </div>
      </div>
    );
  }

  // FULL VIEW FOR ADMIN, PIC / AGEN, AND PEMBELI
  const previewMsg = buildBuyerMessage(order);
  const copyMsg = role === 'pembeli' ? buildBuyerReply(order) : buildBuyerMessage(order);
  const buyerWa = waLink(order.buyerPhone, buildBuyerMessage(order));
  const senderWa = waLink(order.senderPhone, buildSenderMessage(order));
  const salesReplyWa = waLink(order.salesPhone || supportPhone, buildBuyerReply(order));
  const adminOrderWa = waLink(supportPhone, buildAdminOrderNotification(order));
  const eqText = order.currency === 'SAR' ? fmtIDR(order.equivalentIdr) : fmtSAR(order.equivalentSar);
  const neededSar = order.currency === 'SAR' ? Number(order.nominal) : Number(order.equivalentSar || 0);
  const hasCashSarCheck =
    role === 'admin' &&
    typeof cashSarBalance === 'number' &&
    (order.status === 'pending' || order.status === 'processing');
  const stockEnough = hasCashSarCheck ? cashSarBalance >= neededSar : true;
  const termMeta = order.termDepositStatus ? TERM_DEPOSIT_STATUS_META[order.termDepositStatus] : null;
  const isUnassigned = order.salesId === 'unassigned';
  const assignedBanks = order.assignedPaymentBanks || [];
  const verifiedPaidIdr = Math.max(0, Number(order.verifiedPaidIdr || 0));
  const remainingOrderIdr = Math.max(0, Number(order.equivalentIdr || 0) - verifiedPaidIdr);
  const payProgressPct =
    order.equivalentIdr > 0
      ? Math.min(100, Math.round((verifiedPaidIdr / Number(order.equivalentIdr)) * 100))
      : 0;
  const isOrderPaymentVerified =
    order.paymentStatus === 'verified' ||
    order.paymentStatus === 'paid_balance' ||
    verifiedPaidIdr >= Number(order.equivalentIdr || 0);
  const paymentBanksWa =
    assignedBanks.length > 0
      ? waLink(order.buyerPhone, buildPaymentBanksMessage(order, businessName || 'Hamra Exchange'))
      : null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 transition-colors hover:border-slate-300">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
              {order.id}
            </span>
            <OrderStatusBadge status={order.status} />
            {isUnassigned && (role === 'sales' || role === 'admin') && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-200">
                Pesanan Baru Pembeli
              </span>
            )}
            <span className="text-xs text-slate-500">{order.date}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="font-semibold text-slate-900">{order.customerName}</span>
            <span className="text-slate-300">·</span>
            <span className="font-mono text-xs text-slate-600 tabular-nums">{order.buyerPhone}</span>
            <span className="text-slate-300">·</span>
            <PaymentStatusLabel
              status={order.paymentStatus}
              verifiedPaidIdr={verifiedPaidIdr}
              hasAssignedBanks={assignedBanks.length > 0}
              showWalletTerm={role === 'admin'}
            />
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
            {fmtNum(order.nominal)} {order.currency}
          </div>
          <div className="font-mono text-xs text-slate-500 tabular-nums">
            ≈ {eqText} · Kurs {fmtNum(order.kurs)}
          </div>
        </div>
      </div>

      {/* Buyer Visual Order Tracking Stepper */}
      {role === 'pembeli' && <OrderTrackingStepper status={order.status} />}

      {/* Multi-Bank Payment Instructions & Verification Progress (Buyer & Admin) */}
      {(role === 'pembeli' || role === 'admin') &&
        order.status !== 'cancelled' &&
        (assignedBanks.length > 0 || verifiedPaidIdr > 0 || isOrderPaymentVerified) && (
          <div
            className={`mt-3 rounded-xl border p-3.5 space-y-3 text-xs ${
              isOrderPaymentVerified
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-blue-50/60 border-blue-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                {isOrderPaymentVerified ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-emerald-900">Pembayaran Terverifikasi</span>
                  </>
                ) : (
                  <>
                    <Building2 className="w-4 h-4 text-blue-700 shrink-0" />
                    <span className="text-blue-950">
                      {assignedBanks.length > 1
                        ? `Pembayaran Multi-Rekening (${assignedBanks.length} Bank)`
                        : 'Instruksi Pembayaran Transfer'}
                    </span>
                  </>
                )}
              </div>
              <div className="font-mono text-[11px] font-semibold tabular-nums text-slate-700">
                {fmtIDR(verifiedPaidIdr)} / {fmtIDR(order.equivalentIdr)}
              </div>
            </div>

            {order.paymentStatus !== 'paid_balance' && (
              <div className="w-full h-1.5 rounded-full bg-white/80 border border-slate-200/70 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    isOrderPaymentVerified ? 'bg-emerald-600' : 'bg-blue-600'
                  }`}
                  style={{ width: `${isOrderPaymentVerified ? 100 : payProgressPct}%` }}
                />
              </div>
            )}

            {isOrderPaymentVerified ? (
              <p className="text-emerald-800 leading-relaxed">
                Seluruh nominal pembayaran pesanan telah lunas dan diverifikasi oleh Admin.
              </p>
            ) : (
              <>
                {order.paymentInstructionNote && (
                  <p className="text-blue-900">{order.paymentInstructionNote}</p>
                )}

                {assignedBanks.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {assignedBanks.map((b, idx) => (
                      <div
                        key={`${order.id}-ab-${b.bankId}-${idx}`}
                        className="p-2.5 rounded-lg bg-white border border-blue-200/80 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">
                            {b.bankName} · <span className="font-mono text-blue-700 tabular-nums">{b.bankAccount}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            a.n {b.bankHolder} · <strong className="font-mono text-slate-800">{fmtIDR(b.amount)}</strong>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(b.bankAccount);
                              notify(`No. rekening ${b.bankName} disalin.`, 'success');
                            } catch {
                              notify('Gagal menyalin nomor rekening.', 'error');
                            }
                          }}
                          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-slate-50 text-slate-700 text-[11px] font-medium hover:bg-slate-100"
                        >
                          <Copy className="w-3 h-3" />
                          Salin
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <div className="text-[11px] text-slate-600">
                    Sisa tagihan:{' '}
                    <strong className="font-mono text-slate-900 tabular-nums">
                      {fmtIDR(remainingOrderIdr)}
                    </strong>
                    {pendingPaymentTotalIdr > 0 && (
                      <span className="ml-1.5 text-amber-700 font-medium">
                        · {fmtIDR(pendingPaymentTotalIdr)} menunggu verifikasi Admin
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {role === 'pembeli' && onPayOrder && (
                      <button
                        type="button"
                        onClick={() => onPayOrder(order)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
                      >
                        <Building2 className="w-3.5 h-3.5" />
                        Kirim Bukti Pembayaran
                      </button>
                    )}
                    {role === 'admin' && paymentBanksWa && (
                      <a
                        href={paymentBanksWa}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700"
                      >
                        <MessageCircle className="w-3 h-3" />
                        Kirim Rekening WA
                      </a>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

      {/* Cash SAR Availability Indicator for PIC / Agen */}
      {hasCashSarCheck && (
        <div
          className={`mt-3 flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg border text-xs ${
            stockEnough
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {stockEnough ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          )}
          <span>
            {stockEnough
              ? `Stok Cash SAR tersedia (${fmtSAR(cashSarBalance)} vs kebutuhan ${fmtSAR(neededSar)}). Siap diproses.`
              : `Stok Cash SAR belum mencukupi (${fmtSAR(cashSarBalance)} dari ${fmtSAR(neededSar)}). Pertimbangkan Deposit Berjangka atau koordinasi Admin.`}
          </span>
        </div>
      )}

      {/* Key metadata row */}
      <div className="py-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="min-w-0">
          <div className="text-slate-400">Tujuan</div>
          <div className="font-medium text-slate-800 truncate">{order.tujuan || '—'}</div>
        </div>
        <div className="min-w-0">
          <div className="text-slate-400">Status Transfer</div>
          <div className="font-medium text-slate-800 uppercase truncate">{order.statusTransfer}</div>
        </div>
        <div className="min-w-0">
          <div className="text-slate-400">PIC / Agen</div>
          <div className="font-medium text-slate-800 flex items-center gap-1 min-w-0">
            <User className="w-3 h-3 text-slate-400 shrink-0" />
            <span className="truncate">{order.salesName}</span>
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-slate-400">Pengirim</div>
          <div className="font-medium text-slate-800 flex items-center gap-1 min-w-0">
            <Truck className="w-3 h-3 text-slate-400 shrink-0" />
            <span className="truncate">{order.senderName || 'Belum ditugaskan'}</span>
          </div>
        </div>
      </div>

      {/* Deposit Berjangka Summary Banner */}
      {order.isTermDeposit && (
        <div className="mb-3 rounded-xl bg-blue-50/70 border border-blue-200 px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <CalendarClock className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-blue-950">Deposit Berjangka / Kesepakatan</span>
                {termMeta && (
                  <span className={`px-2 py-0.5 text-[11px] font-medium rounded border ${termMeta.badgeClass}`}>
                    {termMeta.label}
                  </span>
                )}
              </div>
              <div className="text-blue-900">
                DP / Awal: <strong className="font-mono">{fmtIDR(order.termDepositAmountIdr || 0)}</strong>
                {order.termDepositDueDate && (
                  <span className="ml-2">· Jatuh tempo: <strong>{order.termDepositDueDate}</strong></span>
                )}
              </div>
              {order.termDepositNote && (
                <div className="text-blue-800">{order.termDepositNote}</div>
              )}
            </div>
          </div>
        </div>
      )}

      {(order.recipientName || order.reservasi || order.ongkir || order.keterangan || (typeof order.destinationLat === 'number' && typeof order.destinationLng === 'number')) && (
        <div className="pb-3 text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {order.recipientName && (
            <span>
              Penerima: <strong className="text-slate-800">{order.recipientName}</strong>
              {order.recipientPhone ? ` (${order.recipientPhone})` : ''}
            </span>
          )}
          {typeof order.destinationLat === 'number' && typeof order.destinationLng === 'number' && (
            <a
              href={
                order.destinationMapsUrl ||
                `https://www.google.com/maps/search/?api=1&query=${order.destinationLat},${order.destinationLng}`
              }
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-rose-700 hover:text-rose-800 hover:underline"
            >
              <MapPin className="w-3.5 h-3.5" />
              Titik Maps ({order.destinationLat.toFixed(4)}, {order.destinationLng.toFixed(4)})
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
          {order.reservasi && <span>Reservasi: <strong className="text-slate-800">{order.reservasi}</strong></span>}
          {order.ongkir && <span>Ongkir: <strong className="text-slate-800">{order.ongkir}</strong></span>}
          {order.keterangan && <span>Catatan: <strong className="text-slate-800">{order.keterangan}</strong></span>}
        </div>
      )}

      {/* Admin Controls */}
      {role === 'admin' && (
        <div className="py-3 border-t border-slate-100 flex flex-wrap items-center gap-3">
          {allowedNext.length > 0 && onChangeStatus && (
            <label className="inline-flex items-center gap-2 text-xs">
              <span className="text-slate-500">Ubah status:</span>
              <select
                value={order.status}
                disabled={busy}
                onChange={(e) => handleStatusChange(e.target.value as OrderStatus)}
                className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 max-w-full focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              >
                <option value={order.status}>{STATUS_META[order.status].label} (Saat ini)</option>
                {allowedNext.map((st) => (
                  <option key={st} value={st}>
                    → {STATUS_META[st].label}
                    {st === 'cancelled' && (order.paymentStatus === 'paid_balance' || verifiedPaidIdr > 0)
                      ? ' (Refund ke Saldo)'
                      : ''}
                  </option>
                ))}
              </select>
            </label>
          )}

          {order.status !== 'completed' && order.status !== 'cancelled' && onAssignSender && (
            senderOptions.length > 0 ? (
              <label className="inline-flex items-center gap-2 text-xs">
                <span className="text-slate-500">Pengirim:</span>
                <select
                  value={order.senderId || ''}
                  disabled={busy}
                  onChange={(e) => handleSenderChange(e.target.value)}
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 max-w-full focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                >
                  <option value="">Pilih pengirim...</option>
                  {senderOptions.map((s) => (
                    <option key={s.uid} value={s.uid}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : onOpenAddStaff ? (
              <button
                type="button"
                onClick={() => onOpenAddStaff('pengirim')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
              >
                <Truck className="w-3.5 h-3.5" />
                + Tambah Pengirim
              </button>
            ) : (
              <span className="text-xs text-slate-500">Belum ada pengirim aktif</span>
            )
          )}

          {order.status !== 'completed' &&
            order.status !== 'cancelled' &&
            !isOrderPaymentVerified &&
            onAssignPaymentBanks && (
              <button
                type="button"
                onClick={() => onAssignPaymentBanks(order)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap"
              >
                <Building2 className="w-3.5 h-3.5" />
                {assignedBanks.length > 0 ? 'Ubah Rekening Bayar' : 'Berikan Rekening Bayar'}
              </button>
            )}
        </div>
      )}

      {/* PIC / Agen Controls: Choose Pengirim & Prepare Order */}
      {role === 'sales' && (order.status === 'pending' || order.status === 'processing') && onAssignSender && (
        <div className="py-3 border-t border-slate-100 flex flex-wrap items-center gap-3">
          {senderOptions.length > 0 ? (
            <label className="inline-flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-600 font-medium">Pilih Pengirim &amp; Siapkan:</span>
              <select
                value={order.senderId || ''}
                disabled={busy}
                onChange={(e) => handleSenderChange(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900 max-w-full focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              >
                <option value="">Pilih pengirim / kurir...</option>
                {senderOptions.map((s) => (
                  <option key={s.uid} value={s.uid}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span className="text-xs text-amber-700">
              Belum ada pengirim aktif. Minta Admin menambahkan akun Pengirim.
            </span>
          )}
        </div>
      )}

      {/* Sales Pending/Processing Order Edit Form */}
      {role === 'sales' && editingNotes && (
        <form onSubmit={handleSaveNotes} className="py-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="block space-y-1 min-w-0">
            <span className="block text-[11px] font-medium text-slate-600">Tujuan</span>
            <input
              type="text"
              value={noteTujuan}
              onChange={(e) => setNoteTujuan(e.target.value)}
              placeholder="Tujuan pengiriman"
              maxLength={LIMITS.TUJUAN_MAX}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
          </label>
          <label className="block space-y-1 min-w-0">
            <span className="block text-[11px] font-medium text-slate-600">Reservasi</span>
            <input
              type="text"
              value={noteReservasi}
              onChange={(e) => setNoteReservasi(e.target.value)}
              placeholder="Kode / nama reservasi"
              maxLength={LIMITS.RESERVASI_MAX}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
          </label>
          <label className="block space-y-1 min-w-0">
            <span className="block text-[11px] font-medium text-slate-600">Ongkir</span>
            <input
              type="text"
              value={noteOngkir}
              onChange={(e) => setNoteOngkir(e.target.value)}
              placeholder="Gratis / nominal"
              maxLength={LIMITS.ONGKIR_MAX}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
          </label>
          <label className="block space-y-1 min-w-0">
            <span className="block text-[11px] font-medium text-slate-600">Keterangan</span>
            <input
              type="text"
              value={noteKeterangan}
              onChange={(e) => setNoteKeterangan(e.target.value)}
              placeholder="Keterangan tambahan"
              maxLength={LIMITS.KETERANGAN_MAX}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
          </label>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingNotes(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 disabled:opacity-50"
            >
              Simpan Catatan
            </button>
          </div>
        </form>
      )}

      {/* Deposit Berjangka Inline Editor (PIC / Agen & Admin) */}
      {(role === 'sales' || role === 'admin') && editingTerm && onUpdateTermDeposit && (
        <form onSubmit={handleSaveTerm} className="py-3.5 border-t border-slate-100 space-y-3 text-xs">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={termEnabled}
              onChange={(e) => setTermEnabled(e.target.checked)}
              className="w-4 h-4 accent-blue-600 rounded"
            />
            <span className="font-semibold text-slate-900">Aktifkan Sistem Deposit Berjangka</span>
          </label>

          {termEnabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block space-y-1 min-w-0">
                <span className="block text-[11px] font-medium text-slate-600">DP / Deposit Awal (IDR)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max={LIMITS.MAX_AMOUNT_IDR}
                  step="1"
                  value={termAmount}
                  onChange={(e) => setTermAmount(e.target.value)}
                  placeholder="0"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </label>
              <label className="block space-y-1 min-w-0">
                <span className="block text-[11px] font-medium text-slate-600">Tanggal Jatuh Tempo</span>
                <input
                  type="date"
                  value={termDueDate}
                  onChange={(e) => setTermDueDate(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </label>
              <label className="block space-y-1 min-w-0">
                <span className="block text-[11px] font-medium text-slate-600">Status Kesepakatan</span>
                <select
                  value={termStatus}
                  onChange={(e) => setTermStatus(e.target.value as TermDepositStatus)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                >
                  <option value="active">Aktif / Kesepakatan</option>
                  <option value="partial">Cicilan / Sebagian</option>
                  <option value="settled">Lunas</option>
                </select>
              </label>
              <label className="block space-y-1 min-w-0">
                <span className="block text-[11px] font-medium text-slate-600">Status Transfer</span>
                <select
                  value={termTransfer}
                  onChange={(e) => setTermTransfer(e.target.value as TransferStatus)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white uppercase focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                >
                  <option value="dp">DP</option>
                  <option value="cicilan">CICILAN</option>
                  <option value="mix">MIX</option>
                  <option value="belum">BELUM</option>
                  <option value="lunas">LUNAS</option>
                </select>
              </label>
              <label className="block space-y-1 sm:col-span-2 lg:col-span-4 min-w-0">
                <span className="block text-[11px] font-medium text-slate-600">Catatan Kesepakatan dengan Pembeli</span>
                <input
                  type="text"
                  value={termNote}
                  onChange={(e) => setTermNote(e.target.value)}
                  placeholder="Contoh: Pembayaran 2 tahap, pelunasan H-3 sebelum pengiriman"
                  maxLength={300}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </label>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingTerm(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-3.5 py-1.5 rounded-lg bg-blue-700 text-white font-semibold hover:bg-blue-800 disabled:opacity-50"
            >
              Simpan Kesepakatan
            </button>
          </div>
        </form>
      )}

      {/* Message Preview Toggle */}
      {expanded && (
        <pre className="my-3 p-3.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words overflow-x-auto">
          {previewMsg}
        </pre>
      )}

      {/* Action Buttons */}
      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
        {onOpenChat && (
          <button
            type="button"
            onClick={() => onOpenChat(order)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Chat
          </button>
        )}

        {onOpenLiveLocation && (order.senderId || role === 'admin') && order.status !== 'cancelled' && (
          <button
            type="button"
            onClick={() => onOpenLiveLocation(order)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap"
          >
            <MapPin className="w-3.5 h-3.5" />
            Live Lokasi
          </button>
        )}

        {(role === 'admin' || role === 'sales') && buyerWa && (
          <a
            href={buyerWa}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            WhatsApp Pembeli
            <ExternalLink className="w-3 h-3 opacity-80" />
          </a>
        )}

        {(role === 'admin' || role === 'sales') && senderWa && (
          <a
            href={senderWa}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
          >
            <Truck className="w-3.5 h-3.5" />
            Kirim ke Pengirim
          </a>
        )}

        {role === 'sales' && adminOrderWa && (
          <a
            href={adminOrderWa}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Lapor Admin
          </a>
        )}

        {role === 'pembeli' && salesReplyWa && (
          <a
            href={salesReplyWa}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Konfirmasi ke PIC / Agen
          </a>
        )}

        {order.hasSenderProof && order.senderProofId && onViewProof && (
          <button
            type="button"
            onClick={() => onViewProof(order)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            Lihat Bukti Penyerahan
          </button>
        )}

        {(role === 'sales' || role === 'admin') &&
          (order.status === 'pending' || order.status === 'processing') &&
          onUpdateTermDeposit &&
          !editingTerm && (
            <button
              type="button"
              onClick={handleOpenTermEditor}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              {order.isTermDeposit ? 'Ubah Deposit Berjangka' : 'Deposit Berjangka'}
            </button>
          )}

        {role === 'sales' &&
          (order.status === 'pending' || order.status === 'processing') &&
          onUpdateSalesNotes &&
          !editingNotes && (
            <button
              type="button"
              onClick={handleOpenEditNotes}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5" />
              Ubah Catatan
            </button>
          )}

        <button
          type="button"
          onClick={() => handleDownloadPdf('nota')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
        >
          <FileDown className="w-3.5 h-3.5" />
          Nota PDF
        </button>

        {role === 'admin' && (
          <button
            type="button"
            onClick={() => handleDownloadPdf('surat_jalan')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            Surat Jalan PDF
          </button>
        )}

        <button
          type="button"
          onClick={() => handleCopy(copyMsg)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Disalin' : 'Salin Format'}
        </button>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap"
        >
          {expanded ? 'Tutup Teks' : 'Lihat Teks WA'}
        </button>
      </div>
    </div>
  );
}
