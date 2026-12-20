import { useEffect, useRef, useState, type FormEvent } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  ExternalLink,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Send,
  Truck,
  X,
} from 'lucide-react';
import { db, extractFriendlyError } from '../firebase';
import {
  LIMITS,
  ROLE_LABEL,
  type ChatChannel,
  type OrderMessageRecord,
  type OrderRecord,
  type UserProfile,
} from '../types';
import { sendOrderMessage } from '../lib/services';
import { fmtDT, toMillis } from '../lib/format';
import { useToast } from './ToastProvider';

interface OrderChatModalProps {
  order: OrderRecord;
  user: UserProfile;
  initialChannel?: ChatChannel;
  onClose: () => void;
  onOpenLiveLocation?: () => void;
}

const ROLE_BADGE: Record<UserProfile['role'], string> = {
  admin: 'bg-slate-900 text-white',
  sales: 'bg-blue-100 text-blue-800',
  pembeli: 'bg-emerald-100 text-emerald-800',
  pengirim: 'bg-amber-100 text-amber-800',
  investor: 'bg-indigo-100 text-indigo-800',
};

const QUICK_REPLIES: Record<UserProfile['role'], string[]> = {
  pengirim: [
    'Saya sedang menuju lokasi pengantaran.',
    'Mohon konfirmasi patokan lokasi / nomor kamar.',
    'Sudah tiba di lokasi, mohon ditemui.',
  ],
  pembeli: [
    'Saya tunggu di lobi utama.',
    'Mohon kabari jika sudah dekat lokasi.',
    'Terima kasih, pesanan sudah sesuai.',
  ],
  sales: [
    'Pesanan sedang disiapkan untuk kurir.',
    'Mohon update posisi pengantaran terkini.',
    'Pengiriman sudah dikoordinasikan dengan pembeli.',
  ],
  admin: [
    'Pesanan sudah diverifikasi, silakan lanjutkan pengiriman.',
    'Mohon kurir segera menuju titik pengantaran.',
    'Terima kasih atas konfirmasinya.',
  ],
  investor: [
    'Mohon update ringkasan transaksi hari ini.',
    'Terima kasih atas laporannya.',
  ],
};

export function OrderChatModal({
  order,
  user,
  initialChannel = 'delivery',
  onClose,
  onOpenLiveLocation,
}: OrderChatModalProps) {
  const { notify } = useToast();
  const isCourier = user.role === 'pengirim';
  const [channel, setChannel] = useState<ChatChannel>(isCourier ? 'delivery' : initialChannel);
  const [messages, setMessages] = useState<OrderMessageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendingPin, setSendingPin] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const activeChannel: ChatChannel = isCourier ? 'delivery' : channel;
    setLoading(true);
    setLoadError(null);
    const q = query(
      collection(db, 'orders', order.id, 'messages'),
      where('channel', '==', activeChannel),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as OrderMessageRecord)
          .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
        setMessages(list);
        setLoading(false);
      },
      (err) => {
        setLoadError(extractFriendlyError(err));
        setLoading(false);
      }
    );
    return unsub;
  }, [order.id, channel, isCourier]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e?: FormEvent, customText?: string) => {
    e?.preventDefault();
    const content = (customText ?? text).trim();
    if (!content || sending) return;
    setSending(true);
    try {
      await sendOrderMessage(user, order, {
        channel: isCourier ? 'delivery' : channel,
        text: content,
      });
      if (!customText) setText('');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSending(false);
    }
  };

  const handleShareLocationPin = () => {
    if (!navigator.geolocation) {
      notify('Perangkat / browser ini tidak mendukung GPS.', 'error');
      return;
    }
    setSendingPin(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await sendOrderMessage(user, order, {
            channel: isCourier ? 'delivery' : channel,
            text: text.trim() || 'Berbagi titik lokasi saya saat ini.',
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          });
          setText('');
          notify('Titik lokasi terkirim ke ruang chat.', 'success');
        } catch (err) {
          notify(extractFriendlyError(err), 'error');
        } finally {
          setSendingPin(false);
        }
      },
      (geoErr) => {
        setSendingPin(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          notify('Izin lokasi ditolak. Aktifkan izin lokasi di browser terlebih dahulu.', 'error');
        } else {
          notify('Gagal mengambil titik lokasi GPS. Coba lagi di area terbuka.', 'error');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
    );
  };

  const quickReplies = QUICK_REPLIES[user.role] || [];
  const activeChannel: ChatChannel = isCourier ? 'delivery' : channel;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Chat Pesanan ${order.id}`}
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl h-[86dvh] max-h-[700px] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-blue-600 shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Chat Pesanan · {order.id}
              </h2>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 truncate mt-0.5">
              {isCourier
                ? `Koordinasi pengantaran ke ${order.tujuan || 'lokasi tujuan'}`
                : `Pembeli: ${order.customerName} · Kurir: ${order.senderName || 'Belum ditugaskan'}`}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenLiveLocation && order.senderId && (
              <button
                type="button"
                onClick={onOpenLiveLocation}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap"
              >
                <MapPin className="w-3.5 h-3.5" />
                Live Lokasi
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg"
              aria-label="Tutup chat"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Channel Switcher (hidden from courier for strict privacy) */}
        {!isCourier ? (
          <div className="px-4 sm:px-5 pt-2.5 pb-2 border-b border-slate-100 bg-white flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setChannel('delivery')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                activeChannel === 'delivery'
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              Koordinasi Kurir
            </button>
            <button
              type="button"
              onClick={() => setChannel('general')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                activeChannel === 'general'
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              Chat Pesanan (Privat Kurir)
            </button>
            <span className="text-[11px] text-slate-400 ml-auto hidden sm:inline">
              {activeChannel === 'delivery'
                ? 'Terlihat oleh Kurir, Pembeli, PIC & Admin'
                : 'Tersembunyi dari Kurir (aman untuk kurs/pembayaran)'}
            </span>
          </div>
        ) : (
          <div className="px-4 py-2 border-b border-amber-100 bg-amber-50/70 text-[11px] text-amber-900 flex items-center gap-1.5 shrink-0">
            <Truck className="w-3.5 h-3.5 shrink-0" />
            <span>Ruang koordinasi pengiriman dengan Admin, PIC / Agen, dan Penerima.</span>
          </div>
        )}

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3 bg-slate-50/60">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-slate-500 text-xs">
              <Loader2 className="w-5 h-5 animate-spin text-slate-700" />
              <span>Memuat percakapan...</span>
            </div>
          ) : loadError ? (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {loadError}
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6">
              <MessageSquare className="w-8 h-8 text-slate-300 mb-2" />
              <p className="text-sm font-medium text-slate-600">Belum ada pesan di ruang ini</p>
              <p className="text-xs text-slate-400 mt-1">
                {activeChannel === 'delivery'
                  ? 'Gunakan ruang ini untuk koordinasi titik temu, jadwal, dan status pengantaran.'
                  : 'Diskusikan kurs, deposit, atau detail pesanan tanpa terlihat oleh kurir.'}
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const mine = msg.senderUid === user.uid;
              const hasCoords = typeof msg.lat === 'number' && typeof msg.lng === 'number';
              const mapHref = hasCoords
                ? `https://www.google.com/maps?q=${msg.lat},${msg.lng}`
                : null;
              return (
                <div key={msg.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[84%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 border shadow-sm ${
                      mine
                        ? 'bg-slate-900 text-white border-slate-900 rounded-br-sm'
                        : 'bg-white text-slate-900 border-slate-200 rounded-bl-sm'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className={`text-[11px] font-semibold ${mine ? 'text-slate-200' : 'text-slate-800'}`}>
                        {mine ? 'Anda' : msg.senderName}
                      </span>
                      <span
                        className={`text-[9px] font-semibold px-1.5 py-0.5 rounded uppercase tracking-wide ${
                          mine ? 'bg-white/15 text-slate-100' : ROLE_BADGE[msg.senderRole]
                        }`}
                      >
                        {ROLE_LABEL[msg.senderRole]}
                      </span>
                    </div>
                    <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">{msg.text}</p>
                    {hasCoords && mapHref && (
                      <a
                        href={mapHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`mt-2 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          mine
                            ? 'bg-blue-600 border-blue-500 text-white hover:bg-blue-500'
                            : 'bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100'
                        }`}
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Titik Lokasi ({msg.lat!.toFixed(5)}, {msg.lng!.toFixed(5)})
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <div
                      className={`text-[10px] font-mono tabular-nums mt-1 ${
                        mine ? 'text-slate-400 text-right' : 'text-slate-400'
                      }`}
                    >
                      {fmtDT(msg.createdAt)}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Quick Replies */}
        {quickReplies.length > 0 && (
          <div className="px-3 sm:px-4 pt-2 pb-1 bg-white border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {quickReplies.map((qr) => (
              <button
                key={qr}
                type="button"
                disabled={sending}
                onClick={() => handleSend(undefined, qr)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
              >
                {qr}
              </button>
            ))}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleSend}
          className="px-3 sm:px-4 py-3 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
        >
          <button
            type="button"
            disabled={sendingPin}
            onClick={handleShareLocationPin}
            title="Kirim titik lokasi GPS saya saat ini"
            className="h-10 px-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-slate-700 hover:text-blue-700 flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
          >
            {sendingPin ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />}
          </button>
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={LIMITS.CHAT_MESSAGE_MAX}
            placeholder={
              activeChannel === 'delivery'
                ? 'Tulis pesan koordinasi pengantaran...'
                : 'Tulis pesan pesanan (tidak terlihat kurir)...'
            }
            className="flex-1 min-w-0 h-10 px-3.5 rounded-xl border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className="h-10 px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span className="hidden sm:inline">Kirim</span>
          </button>
        </form>
      </div>
    </div>
  );
}
