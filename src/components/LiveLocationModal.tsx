import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  MessageSquare,
  Navigation,
  Radio,
  Square,
  Truck,
  X,
} from 'lucide-react';
import { db, extractFriendlyError } from '../firebase';
import {
  LIMITS,
  type CourierLocationRecord,
  type OrderRecord,
  type UserProfile,
} from '../types';
import { stopCourierLocationSharing, upsertCourierLocation } from '../lib/services';
import { fmtDT, toMillis } from '../lib/format';
import { useToast } from './ToastProvider';

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const DEFAULT_CENTER = { lat: 21.4225, lng: 39.8262 }; // Makkah default view
const WRITE_INTERVAL_MS = 8000;
const MIN_MOVE_METERS = 15;

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function MapsLoadStatusNotice() {
  const status = useApiLoadingStatus();
  if (status === APILoadingStatus.AUTH_FAILURE || status === APILoadingStatus.FAILED) {
    return (
      <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-50/95 p-6 text-center">
        <div className="max-w-sm space-y-2">
          <AlertTriangle className="w-7 h-7 text-amber-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-900">Peta Google Maps tidak dapat dimuat</p>
          <p className="text-xs text-slate-600">
            Periksa koneksi internet atau status kuota Google Maps. Koordinat GPS tetap dapat dibuka langsung lewat tombol Buka di Google Maps.
          </p>
        </div>
      </div>
    );
  }
  return null;
}

function MapPanController({
  lat,
  lng,
  autoCenter,
}: {
  lat: number | null;
  lng: number | null;
  autoCenter: boolean;
}) {
  const map = useMap();
  const hasCenteredRef = useRef(false);

  useEffect(() => {
    if (!map || lat === null || lng === null) return;
    if (!hasCenteredRef.current || autoCenter) {
      map.panTo({ lat, lng });
      if (!hasCenteredRef.current) {
        map.setZoom(15);
        hasCenteredRef.current = true;
      }
    }
  }, [map, lat, lng, autoCenter]);

  return null;
}

function CourierMarkerPin({
  loc,
  active,
  onSelect,
  onOpenChat,
}: {
  loc: CourierLocationRecord;
  active: boolean;
  onSelect?: (orderId: string) => void;
  onOpenChat?: (orderId: string) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(active);

  useEffect(() => {
    if (active) setOpen(true);
  }, [active]);

  const gmapsNavUrl = `https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}`;
  const isStale = Date.now() - toMillis(loc.updatedAt) > 5 * 60 * 1000;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: loc.lat, lng: loc.lng }}
        title={`${loc.senderName} — ${loc.orderId}`}
        onClick={() => {
          setOpen(true);
          onSelect?.(loc.orderId);
        }}
      >
        <div className="relative flex flex-col items-center cursor-pointer">
          <div
            className={`px-2 py-0.5 mb-1 rounded-md text-[10px] font-bold shadow border whitespace-nowrap ${
              loc.isSharing && !isStale
                ? 'bg-emerald-600 text-white border-emerald-700'
                : 'bg-slate-800 text-white border-slate-900'
            }`}
          >
            {loc.senderName}
          </div>
          <div
            className={`w-9 h-9 rounded-full flex items-center justify-center shadow-lg border-2 border-white ${
              loc.isSharing && !isStale ? 'bg-emerald-600' : 'bg-slate-600'
            }`}
          >
            <Truck className="w-4 h-4 text-white" />
          </div>
        </div>
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={() => setOpen(false)}>
          <div className="p-1 text-xs space-y-1.5 text-slate-800">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <span>{loc.senderName}</span>
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                  loc.isSharing && !isStale
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {loc.isSharing ? (isStale ? 'Tidak aktif >5m' : 'Live') : 'Berhenti'}
              </span>
            </div>
            <div className="font-mono text-[11px] text-slate-600">{loc.orderId}</div>
            {loc.destinationText && (
              <div className="text-[11px]">
                Tujuan: <strong>{loc.destinationText}</strong>
              </div>
            )}
            {loc.note && <div className="text-[11px] text-slate-600">{loc.note}</div>}
            <div className="text-[10px] font-mono text-slate-500">
              Update: {fmtDT(loc.updatedAt)}
              {typeof loc.accuracy === 'number' ? ` · ±${Math.round(loc.accuracy)}m` : ''}
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <a
                href={gmapsNavUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700"
              >
                <Navigation className="w-3 h-3" />
                Rute
              </a>
              {onOpenChat && (
                <button
                  type="button"
                  onClick={() => onOpenChat(loc.orderId)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800"
                >
                  <MessageSquare className="w-3 h-3" />
                  Chat
                </button>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface LiveLocationModalProps {
  order: OrderRecord;
  user: UserProfile;
  onClose: () => void;
  onOpenChat?: () => void;
}

const COURIER_STATUS_NOTES = [
  'Menuju lokasi pengantaran',
  'Lalu lintas padat / sedikit tertahan',
  'Hampir tiba di lokasi tujuan',
  'Sudah tiba di lobi / titik temu',
];

export function LiveLocationModal({
  order,
  user,
  onClose,
  onOpenChat,
}: LiveLocationModalProps) {
  const { notify } = useToast();
  const canBroadcast =
    (user.role === 'pengirim' && order.senderId === user.uid && (order.status === 'processing' || order.status === 'sent')) ||
    user.role === 'admin';

  const [locationDoc, setLocationDoc] = useState<CourierLocationRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [subError, setSubError] = useState<string | null>(null);
  const [watching, setWatching] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [autoCenter, setAutoCenter] = useState(true);
  const [statusNote, setStatusNote] = useState(COURIER_STATUS_NOTES[0]);

  const watchIdRef = useRef<number | null>(null);
  const watchingRef = useRef(false);
  const lastWriteRef = useRef<{ time: number; lat: number; lng: number } | null>(null);
  const statusNoteRef = useRef(statusNote);
  statusNoteRef.current = statusNote;

  // Subscribe to this order's live location doc only while the modal is open
  useEffect(() => {
    setLoading(true);
    setSubError(null);
    const unsub = onSnapshot(
      doc(db, 'courierLocations', order.id),
      (snap) => {
        if (snap.exists()) {
          setLocationDoc(snap.data() as CourierLocationRecord);
        } else {
          setLocationDoc(null);
        }
        setLoading(false);
      },
      (err) => {
        setSubError(extractFriendlyError(err));
        setLoading(false);
      }
    );
    return unsub;
  }, [order.id]);

  const stopWatchInternal = useCallback(() => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    watchingRef.current = false;
    setWatching(false);
  }, []);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      watchingRef.current = false;
    };
  }, []);

  const pushPosition = useCallback(
    async (pos: GeolocationPosition, force = false) => {
      const now = Date.now();
      const { latitude, longitude, accuracy, heading, speed } = pos.coords;
      const last = lastWriteRef.current;
      if (!force && last) {
        const elapsed = now - last.time;
        const moved = haversineMeters(last.lat, last.lng, latitude, longitude);
        if (elapsed < WRITE_INTERVAL_MS && moved < MIN_MOVE_METERS) {
          return;
        }
      }
      lastWriteRef.current = { time: now, lat: latitude, lng: longitude };
      await upsertCourierLocation(user, order, {
        lat: latitude,
        lng: longitude,
        accuracy,
        heading,
        speed,
        note: statusNoteRef.current,
        isSharing: true,
      });
    },
    [user, order]
  );

  const handleStartLiveSharing = () => {
    if (!navigator.geolocation) {
      notify('Perangkat / browser ini tidak mendukung GPS.', 'error');
      return;
    }
    setGeoBusy(true);
    const id = navigator.geolocation.watchPosition(
      async (pos) => {
        try {
          const isFirst = !watchingRef.current;
          watchingRef.current = true;
          await pushPosition(pos, isFirst);
          setWatching(true);
        } catch (err) {
          notify(extractFriendlyError(err), 'error');
          stopWatchInternal();
        } finally {
          setGeoBusy(false);
        }
      },
      (geoErr) => {
        setGeoBusy(false);
        stopWatchInternal();
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          notify('Izin lokasi ditolak. Aktifkan izin GPS pada browser Anda.', 'error');
        } else {
          notify('Gagal membaca sinyal GPS. Pastikan lokasi aktif.', 'error');
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 3000 }
    );
    watchIdRef.current = id;
  };

  const handleStopLiveSharing = async () => {
    stopWatchInternal();
    try {
      await stopCourierLocationSharing(user, order);
      notify('Berbagi lokasi live dihentikan.', 'info');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    }
  };

  const handleSendOnce = () => {
    if (!navigator.geolocation) {
      notify('Perangkat / browser ini tidak mendukung GPS.', 'error');
      return;
    }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await pushPosition(pos, true);
          notify('Posisi terbaru berhasil dikirim.', 'success');
        } catch (err) {
          notify(extractFriendlyError(err), 'error');
        } finally {
          setGeoBusy(false);
        }
      },
      () => {
        setGeoBusy(false);
        notify('Gagal mengambil sinyal GPS. Pastikan izin lokasi aktif.', 'error');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
    );
  };

  const isStale = locationDoc ? Date.now() - toMillis(locationDoc.updatedAt) > 5 * 60 * 1000 : false;
  const externalMapUrl = locationDoc
    ? `https://www.google.com/maps/dir/?api=1&destination=${locationDoc.lat},${locationDoc.lng}`
    : null;
  const hasDestCoords =
    typeof order.destinationLat === 'number' && typeof order.destinationLng === 'number';
  const destSearchUrl = hasDestCoords
    ? `https://www.google.com/maps/dir/?api=1&destination=${order.destinationLat},${order.destinationLng}`
    : order.tujuan
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.tujuan)}`
      : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Live Lokasi ${order.id}`}
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Live Lokasi Kurir · {order.id}
              </h2>
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              Kurir: <strong className="text-slate-700">{order.senderName || 'Belum ditugaskan'}</strong>
              {order.tujuan ? ` · Tujuan: ${order.tujuan}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenChat && (
              <button
                type="button"
                onClick={onOpenChat}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Chat
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg"
              aria-label="Tutup peta"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {subError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {subError}
            </div>
          )}

          {/* Status bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded font-semibold ${
                    locationDoc?.isSharing && !isStale
                      ? 'bg-emerald-100 text-emerald-800'
                      : locationDoc
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  <Radio className="w-3 h-3" />
                  {locationDoc
                    ? locationDoc.isSharing
                      ? isStale
                        ? 'Sinyal > 5 menit lalu'
                        : 'Berbagi Lokasi Aktif'
                      : 'Berbagi Lokasi Berhenti'
                    : 'Belum ada posisi GPS'}
                </span>
                {locationDoc && (
                  <span className="font-mono text-slate-600 tabular-nums">
                    {locationDoc.lat.toFixed(5)}, {locationDoc.lng.toFixed(5)}
                  </span>
                )}
              </div>
              {locationDoc ? (
                <div className="text-slate-600">
                  {locationDoc.note && <span className="font-medium text-slate-800">{locationDoc.note} · </span>}
                  Diperbarui {fmtDT(locationDoc.updatedAt)}
                  {typeof locationDoc.accuracy === 'number' && ` · Akurasi ±${Math.round(locationDoc.accuracy)} m`}
                </div>
              ) : (
                <div className="text-slate-500">
                  {canBroadcast
                    ? 'Tekan "Mulai Bagikan Lokasi Live" di bawah agar Admin, PIC / Agen, dan Pembeli dapat memantau perjalanan Anda.'
                    : 'Menunggu kurir mengaktifkan berbagi lokasi GPS.'}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {locationDoc && (
                <button
                  type="button"
                  onClick={() => setAutoCenter((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-medium ${
                    autoCenter
                      ? 'bg-blue-50 border-blue-200 text-blue-800'
                      : 'bg-white border-slate-300 text-slate-600'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  {autoCenter ? 'Ikuti Kurir' : 'Bebas Geser'}
                </button>
              )}
              {externalMapUrl && (
                <a
                  href={externalMapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Google Maps
                </a>
              )}
              {destSearchUrl && (
                <a
                  href={destSearchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold hover:bg-rose-100"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  {hasDestCoords ? 'Rute ke Tujuan' : 'Cari Tujuan'}
                </a>
              )}
            </div>
          </div>

          {/* Map Canvas */}
          <div className="relative w-full h-[320px] sm:h-[380px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
            {!GOOGLE_MAPS_API_KEY ? (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center text-sm text-slate-600 gap-2">
                <MapPin className="w-7 h-7 text-slate-400" />
                <p>Kunci Google Maps belum tersedia pada lingkungan ini.</p>
                {externalMapUrl && (
                  <a
                    href={externalMapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Buka Posisi di Google Maps
                  </a>
                )}
              </div>
            ) : loading ? (
              <div className="h-full flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin text-slate-700" />
                Memuat lokasi kurir...
              </div>
            ) : (
              <APIProvider
                apiKey={GOOGLE_MAPS_API_KEY}
                language="id"
                region="ID"
                libraries={['marker']}
              >
                <MapsLoadStatusNotice />
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  defaultCenter={
                    locationDoc
                      ? { lat: locationDoc.lat, lng: locationDoc.lng }
                      : hasDestCoords
                        ? { lat: order.destinationLat!, lng: order.destinationLng! }
                        : DEFAULT_CENTER
                  }
                  defaultZoom={locationDoc || hasDestCoords ? 15 : 12}
                  gestureHandling="greedy"
                  mapTypeControl={false}
                  streetViewControl={false}
                  fullscreenControl={true}
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  style={{ width: '100%', height: '100%' }}
                >
                  <MapPanController
                    lat={locationDoc?.lat ?? (hasDestCoords ? order.destinationLat! : null)}
                    lng={locationDoc?.lng ?? (hasDestCoords ? order.destinationLng! : null)}
                    autoCenter={autoCenter}
                  />
                  {hasDestCoords && (
                    <AdvancedMarker
                      position={{ lat: order.destinationLat!, lng: order.destinationLng! }}
                      title={`Tujuan: ${order.recipientName || order.customerName}`}
                    >
                      <div className="flex flex-col items-center">
                        <div className="px-2 py-0.5 mb-1 rounded bg-rose-600 text-white text-[10px] font-bold shadow whitespace-nowrap">
                          Tujuan
                        </div>
                        <div className="w-8 h-8 rounded-full bg-rose-600 border-2 border-white shadow-lg flex items-center justify-center">
                          <MapPin className="w-4 h-4 text-white" />
                        </div>
                      </div>
                    </AdvancedMarker>
                  )}
                  {locationDoc && <CourierMarkerPin loc={locationDoc} active={true} />}
                </GoogleMap>
              </APIProvider>
            )}
          </div>

          {/* Courier Broadcast Controls (explicit, revocable consent) */}
          {canBroadcast && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
              <div className="text-xs text-emerald-950 font-semibold">
                Kontrol Berbagi Lokasi Kurir (Persetujuan Aktif)
              </div>
              <p className="text-[11px] text-emerald-900 leading-relaxed">
                Lokasi GPS Anda hanya dibagikan ke Admin, PIC / Agen, dan Pembeli pesanan ini selama tombol berbagi aktif, dan otomatis berhenti saat Anda menekan Hentikan atau menutup jendela ini.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-slate-700">Catatan Perjalanan</span>
                  <input
                    type="text"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    maxLength={LIMITS.LOCATION_NOTE_MAX}
                    placeholder="Contoh: Menuju lobi utara..."
                    className="w-full h-9 px-3 rounded-lg bg-white border border-slate-300 text-xs focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                </label>
                <div className="flex flex-wrap items-end gap-1.5">
                  {COURIER_STATUS_NOTES.slice(0, 2).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setStatusNote(preset)}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {!watching ? (
                  <button
                    type="button"
                    disabled={geoBusy}
                    onClick={handleStartLiveSharing}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {geoBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Radio className="w-3.5 h-3.5" />}
                    Mulai Bagikan Lokasi Live
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStopLiveSharing}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                  >
                    <Square className="w-3.5 h-3.5" />
                    Hentikan Berbagi Lokasi
                  </button>
                )}

                <button
                  type="button"
                  disabled={geoBusy}
                  onClick={handleSendOnce}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-slate-800 text-xs font-semibold hover:bg-slate-50 disabled:opacity-60"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  Kirim Posisi Sekarang
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface AdminLiveFleetPanelProps {
  locations: CourierLocationRecord[];
  orders: OrderRecord[];
  onOpenOrderChat: (order: OrderRecord) => void;
  onOpenOrderMap: (order: OrderRecord) => void;
}

export function AdminLiveFleetPanel({
  locations,
  orders,
  onOpenOrderChat,
  onOpenOrderMap,
}: AdminLiveFleetPanelProps) {
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(locations[0]?.orderId ?? null);

  const sortedLocations = useMemo(
    () => [...locations].sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt)),
    [locations]
  );

  const activeCount = useMemo(
    () =>
      sortedLocations.filter(
        (l) => l.isSharing && Date.now() - toMillis(l.updatedAt) <= 5 * 60 * 1000
      ).length,
    [sortedLocations]
  );

  const focusedLoc =
    sortedLocations.find((l) => l.orderId === selectedOrderId) || sortedLocations[0] || null;

  const findOrder = (orderId: string) => orders.find((o) => o.id === orderId) || null;

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Pemantauan Live Lokasi Kurir</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Pantau posisi kurir yang sedang mengantar pesanan secara real-time. Klik pin kurir untuk membuka rute atau chat.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
          <div>
            <div className="font-sans text-[11px] text-slate-500">Kurir Live (&lt;5m)</div>
            <div className="text-xl font-bold text-emerald-700">{activeCount}</div>
          </div>
          <div>
            <div className="font-sans text-[11px] text-slate-500">Total Titik Tersimpan</div>
            <div className="text-xl font-bold text-slate-900">{sortedLocations.length}</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 relative h-[420px] sm:h-[480px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
          {!GOOGLE_MAPS_API_KEY ? (
            <div className="h-full flex items-center justify-center p-6 text-sm text-slate-500">
              Kunci Google Maps belum aktif pada lingkungan ini.
            </div>
          ) : (
            <APIProvider
              apiKey={GOOGLE_MAPS_API_KEY}
              language="id"
              region="ID"
              libraries={['marker']}
            >
              <MapsLoadStatusNotice />
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={
                  focusedLoc ? { lat: focusedLoc.lat, lng: focusedLoc.lng } : DEFAULT_CENTER
                }
                defaultZoom={focusedLoc ? 13 : 11}
                gestureHandling="greedy"
                mapTypeControl={false}
                streetViewControl={false}
                fullscreenControl={true}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
              >
                {focusedLoc && (
                  <MapPanController
                    lat={focusedLoc.lat}
                    lng={focusedLoc.lng}
                    autoCenter={true}
                  />
                )}
                {sortedLocations.map((loc) => (
                  <CourierMarkerPin
                    key={loc.orderId}
                    loc={loc}
                    active={loc.orderId === focusedLoc?.orderId}
                    onSelect={(oid) => setSelectedOrderId(oid)}
                    onOpenChat={(oid) => {
                      const ord = findOrder(oid);
                      if (ord) onOpenOrderChat(ord);
                    }}
                  />
                ))}
              </GoogleMap>
            </APIProvider>
          )}
        </div>

        <div className="lg:col-span-4 space-y-2.5 max-h-[480px] overflow-y-auto">
          {sortedLocations.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
              Belum ada kurir yang membagikan lokasi live. Minta pengirim menekan tombol <strong>Live Lokasi</strong> pada tugas pengantaran mereka.
            </div>
          ) : (
            sortedLocations.map((loc) => {
              const ord = findOrder(loc.orderId);
              const isStale = Date.now() - toMillis(loc.updatedAt) > 5 * 60 * 1000;
              const selected = loc.orderId === focusedLoc?.orderId;
              return (
                <div
                  key={loc.orderId}
                  onClick={() => setSelectedOrderId(loc.orderId)}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-colors space-y-2 ${
                    selected
                      ? 'bg-blue-50/60 border-blue-400'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {loc.senderName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">{loc.orderId}</div>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded shrink-0 ${
                        loc.isSharing && !isStale
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {loc.isSharing ? (isStale ? '>5m lalu' : 'Live') : 'Berhenti'}
                    </span>
                  </div>
                  {loc.destinationText && (
                    <div className="text-xs text-slate-700 truncate">
                      Tujuan: <strong>{loc.destinationText}</strong>
                    </div>
                  )}
                  {loc.note && <div className="text-[11px] text-slate-500 line-clamp-2">{loc.note}</div>}
                  <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                    Update {fmtDT(loc.updatedAt)}
                  </div>
                  {ord && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenOrderMap(ord);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 text-[11px] font-medium hover:bg-slate-50"
                      >
                        <MapPin className="w-3 h-3" />
                        Perbesar Peta
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenOrderChat(ord);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800"
                      >
                        <MessageSquare className="w-3 h-3" />
                        Chat
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
