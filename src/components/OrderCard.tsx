import { useState, type FormEvent } from 'react';
import { Camera, Check, Copy, ExternalLink, FileDown, MessageCircle, Pencil, Truck, User } from 'lucide-react';
import {
  LIMITS,
  ORDER_TRANSITIONS,
  STATUS_META,
  type OrderRecord,
  type OrderStatus,
  type StaffDirectoryEntry,
  type UserRole,
} from '../types';
import {
  buildAdminOrderNotification,
  buildBuyerMessage,
  buildBuyerReply,
  buildSenderMessage,
  buildSenderReply,
  fmtIDR,
  fmtNum,
  fmtSAR,
  waLink,
} from '../lib/format';
import { OrderStatusBadge, PaymentStatusLabel } from './StatusBadge';
import { useToast } from './ToastProvider';
import { exportOrderPdf } from '../lib/pdf';

interface OrderCardProps {
  order: OrderRecord;
  role: UserRole;
  staffList?: StaffDirectoryEntry[];
  onChangeStatus?: (order: OrderRecord, status: OrderStatus) => Promise<void>;
  onAssignSender?: (order: OrderRecord, sender: StaffDirectoryEntry) => Promise<void>;
  onOpenSenderProofUpload?: (order: OrderRecord) => void;
  onViewProof?: (order: OrderRecord) => void;
  onOpenAddStaff?: (defaultRole: 'sales' | 'pengirim') => void;
  businessName?: string;
  supportPhone?: string;
  onUpdateSalesNotes?: (
    order: OrderRecord,
    fields: { tujuan: string; reservasi: string; ongkir: string; keterangan: string }
  ) => Promise<void>;
}

export function OrderCard({
  order,
  role,
  staffList = [],
  onChangeStatus,
  onAssignSender,
  onOpenSenderProofUpload,
  onViewProof,
  onOpenAddStaff,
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

  const previewMsg =
    role === 'pengirim' ? buildSenderMessage(order) : buildBuyerMessage(order);
  const copyMsg =
    role === 'pembeli'
      ? buildBuyerReply(order)
      : role === 'pengirim'
        ? buildSenderReply(order)
        : buildBuyerMessage(order);

  const senderOptions = staffList.filter((s) => s.active && s.role === 'pengirim');
  const allowedNext = ORDER_TRANSITIONS[order.status] || [];

  const buyerWa = waLink(order.buyerPhone, buildBuyerMessage(order));
  const senderWa = waLink(order.senderPhone, buildSenderMessage(order));
  const salesReplyWa = waLink(order.salesPhone || supportPhone, buildBuyerReply(order));
  const senderConfirmWa = waLink(order.salesPhone || supportPhone, buildSenderReply(order));
  const recipientWa = waLink(
    order.buyerPhone,
    `Halo ${order.customerName}, saya ${order.senderName || 'Pengirim'} dari Hamra Exchange terkait pesanan *${order.id}* (${fmtNum(order.nominal)} ${order.currency}).`
  );
  const adminOrderWa = waLink(supportPhone, buildAdminOrderNotification(order));

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(copyMsg);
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

  const eqText = order.currency === 'SAR' ? fmtIDR(order.equivalentIdr) : fmtSAR(order.equivalentSar);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 transition-colors hover:border-slate-300">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
              {order.id}
            </span>
            <OrderStatusBadge status={order.status} />
            <span className="text-xs text-slate-500">{order.date}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="font-semibold text-slate-900">{order.customerName}</span>
            <span className="text-slate-300">·</span>
            <span className="font-mono text-xs text-slate-600 tabular-nums">{order.buyerPhone}</span>
            <span className="text-slate-300">·</span>
            <PaymentStatusLabel status={order.paymentStatus} />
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

      {(order.reservasi || order.ongkir || order.keterangan) && (
        <div className="pb-3 text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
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
                    {st === 'cancelled' && order.paymentStatus === 'paid_balance' ? ' (Refund Saldo)' : ''}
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
        </div>
      )}

      {/* Sales Pending Order Edit Form */}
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

      {/* Message Preview Toggle */}
      {expanded && (
        <pre className="my-3 p-3.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words overflow-x-auto">
          {previewMsg}
        </pre>
      )}

      {/* Action Buttons */}
      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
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

        {role === 'admin' && senderWa && (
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Kirim ke Admin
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

        {role === 'pengirim' && senderConfirmWa && (
          <a
            href={senderConfirmWa}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Konfirmasi ke Admin
          </a>
        )}

        {role === 'pengirim' && recipientWa && (
          <a
            href={recipientWa}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Hubungi Penerima
          </a>
        )}

        {role === 'pengirim' && order.status === 'processing' && !order.hasSenderProof && onOpenSenderProofUpload && (
          <button
            type="button"
            onClick={() => onOpenSenderProofUpload(order)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            Unggah Bukti &amp; Tandai Terkirim
          </button>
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

        {role === 'sales' && order.status === 'pending' && onUpdateSalesNotes && !editingNotes && (
          <button
            type="button"
            onClick={handleOpenEditNotes}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Pencil className="w-3.5 h-3.5" />
            Ubah Catatan
          </button>
        )}

        {(role === 'pembeli' || role === 'sales' || role === 'admin') && (
          <button
            type="button"
            onClick={() => handleDownloadPdf('nota')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            Nota PDF
          </button>
        )}

        {(role === 'pengirim' || role === 'admin') && (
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
          onClick={handleCopy}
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
