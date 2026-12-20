import { useEffect, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { AlertTriangle, Check, Crosshair, ExternalLink, Loader2, MapPin, X } from 'lucide-react';
import { useToast } from './ToastProvider';

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const DEFAULT_CENTER = { lat: 21.4225, lng: 39.8262 }; // Makkah default center

function MapsLoadNotice() {
  const status = useApiLoadingStatus();
  if (status === APILoadingStatus.AUTH_FAILURE || status === APILoadingStatus.FAILED) {
    return (
      <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-50/95 p-6 text-center">
        <div className="max-w-sm space-y-2">
          <AlertTriangle className="w-7 h-7 text-amber-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-900">Peta Google Maps tidak dapat dimuat</p>
          <p className="text-xs text-slate-600">
            Periksa koneksi internet Anda atau gunakan tombol <strong>Gunakan GPS Saya</strong> untuk mengambil titik koordinat langsung.
          </p>
        </div>
      </div>
    );
  }
  return null;
}

function PickerPanController({ target }: { target: { lat: number; lng: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (!map || !target) return;
    map.panTo(target);
    if ((map.getZoom() ?? 0) < 14) {
      map.setZoom(16);
    }
  }, [map, target]);
  return null;
}

interface LocationPickerModalProps {
  initialLat?: number | null;
  initialLng?: number | null;
  destinationText?: string;
  onConfirm: (coords: { lat: number; lng: number }) => void;
  onClose: () => void;
}

export function LocationPickerModal({
  initialLat = null,
  initialLng = null,
  destinationText = '',
  onConfirm,
  onClose,
}: LocationPickerModalProps) {
  const { notify } = useToast();
  const hasInitial =
    typeof initialLat === 'number' &&
    typeof initialLng === 'number' &&
    Number.isFinite(initialLat) &&
    Number.isFinite(initialLng);

  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(
    hasInitial ? { lat: initialLat!, lng: initialLng! } : null
  );
  const [panTarget, setPanTarget] = useState<{ lat: number; lng: number } | null>(
    hasInitial ? { lat: initialLat!, lng: initialLng! } : null
  );
  const [locating, setLocating] = useState(false);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      notify('Perangkat / browser ini tidak mendukung GPS.', 'error');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setPin(next);
        setPanTarget(next);
        setLocating(false);
        notify('Titik lokasi GPS Anda berhasil diambil.', 'success');
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          notify('Izin lokasi ditolak. Aktifkan izin GPS browser atau klik titik langsung di peta.', 'error');
        } else {
          notify('Gagal membaca GPS. Silakan ketuk titik lokasi langsung di peta.', 'error');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
    );
  };

  const gmapsPreviewUrl = pin
    ? `https://www.google.com/maps/search/?api=1&query=${pin.lat},${pin.lng}`
    : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pilih Titik Lokasi Google Maps"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-rose-600 shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Pilih Titik Lokasi Pengantaran
              </h2>
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {destinationText
                ? `Alamat: ${destinationText} · Ketuk peta atau geser pin untuk akurasi.`
                : 'Ketuk area pada peta atau geser pin merah ke titik pengantaran yang tepat.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg shrink-0"
            aria-label="Tutup pemilih lokasi"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={locating}
              onClick={handleUseGps}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60"
            >
              {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5" />}
              {locating ? 'Mengambil GPS...' : 'Gunakan Lokasi GPS Saya'}
            </button>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {pin ? (
                <>
                  <span className="font-mono text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-1.5 rounded-lg tabular-nums">
                    {pin.lat.toFixed(6)}, {pin.lng.toFixed(6)}
                  </span>
                  {gmapsPreviewUrl && (
                    <a
                      href={gmapsPreviewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-700 font-medium hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Cek Maps
                    </a>
                  )}
                </>
              ) : (
                <span className="text-slate-500">Belum ada titik dipilih — ketuk pada peta.</span>
              )}
            </div>
          </div>

          <div className="relative w-full h-[320px] sm:h-[380px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
            {!GOOGLE_MAPS_API_KEY ? (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center text-xs text-slate-600 gap-2">
                <MapPin className="w-7 h-7 text-slate-400" />
                <p>Peta interaktif belum tersedia di lingkungan ini. Gunakan tombol <strong>Gunakan Lokasi GPS Saya</strong> di atas.</p>
              </div>
            ) : (
              <APIProvider
                apiKey={GOOGLE_MAPS_API_KEY}
                language="id"
                region="ID"
                libraries={['marker']}
              >
                <MapsLoadNotice />
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  defaultCenter={pin || DEFAULT_CENTER}
                  defaultZoom={pin ? 16 : 12}
                  gestureHandling="greedy"
                  mapTypeControl={false}
                  streetViewControl={false}
                  fullscreenControl={true}
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  style={{ width: '100%', height: '100%' }}
                  onClick={(ev) => {
                    const latLng = ev.detail.latLng;
                    if (!latLng) return;
                    setPin({
                      lat: Number(latLng.lat.toFixed(6)),
                      lng: Number(latLng.lng.toFixed(6)),
                    });
                  }}
                >
                  <PickerPanController target={panTarget} />
                  {pin && (
                    <AdvancedMarker
                      position={pin}
                      draggable={true}
                      title="Titik Pengantaran (geser untuk menyesuaikan)"
                      onDragEnd={(ev) => {
                        const pos = ev.latLng;
                        if (!pos) return;
                        setPin({
                          lat: Number(pos.lat().toFixed(6)),
                          lng: Number(pos.lng().toFixed(6)),
                        });
                      }}
                    >
                      <div className="flex flex-col items-center cursor-grab active:cursor-grabbing">
                        <div className="px-2 py-0.5 mb-1 rounded bg-rose-600 text-white text-[10px] font-bold shadow whitespace-nowrap">
                          Titik Antar
                        </div>
                        <div className="w-8 h-8 rounded-full bg-rose-600 border-2 border-white shadow-lg flex items-center justify-center">
                          <MapPin className="w-4 h-4 text-white" />
                        </div>
                      </div>
                    </AdvancedMarker>
                  )}
                </GoogleMap>
              </APIProvider>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500">
            Titik ini akan dikirim ke kurir &amp; Admin agar pengantaran lebih akurat.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={!pin}
              onClick={() => pin && onConfirm(pin)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              Gunakan Titik Ini
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
