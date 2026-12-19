import { useState } from 'react';
import { Camera, CheckCircle2, FileDown, Loader2, MessageCircle } from 'lucide-react';
import type { OrderRecord, UserProfile } from '../types';
import { compressImageSecure, supportWaLink } from '../lib/format';
import { exportSenderReportPdf } from '../lib/pdf';
import { submitDeliveryProof } from '../lib/services';
import { extractFriendlyError } from '../firebase';
import { useToast } from './ToastProvider';
import { OrderCard } from './OrderCard';
import { Modal, ProofViewerModal } from './Modal';
import { OrderChatModal } from './OrderChatModal';
import { LiveLocationModal } from './LiveLocationModal';

interface SenderViewProps {
  user: UserProfile;
  orders: OrderRecord[];
  businessName?: string;
  supportPhone?: string;
}

export function SenderView({ user, orders, businessName, supportPhone }: SenderViewProps) {
  const { notify } = useToast();
  const [uploadOrder, setUploadOrder] = useState<OrderRecord | null>(null);
  const [proof, setProof] = useState<{ dataUrl: string; mimeType: 'image/jpeg' } | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [viewProofOrder, setViewProofOrder] = useState<OrderRecord | null>(null);
  const [chatOrder, setChatOrder] = useState<OrderRecord | null>(null);
  const [mapOrder, setMapOrder] = useState<OrderRecord | null>(null);

  const activeTasks = orders.filter((o) => o.status === 'processing');
  const sentOrDone = orders.filter((o) => o.status === 'sent' || o.status === 'completed');

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setCompressing(true);
    try {
      const res = await compressImageSecure(file);
      setProof(res);
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setCompressing(false);
    }
  };

  const handleConfirmSent = async () => {
    if (!uploadOrder || !proof || submitting) return;
    setSubmitting(true);
    try {
      await submitDeliveryProof(user, uploadOrder, proof);
      notify(`Pesanan ${uploadOrder.id} ditandai terkirim dengan bukti.`, 'success');
      setUploadOrder(null);
      setProof(null);
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Daftar Pengantaran</p>
          <h1 className="text-xl font-bold text-slate-900 mt-0.5">{user.name}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-5 text-sm font-mono tabular-nums">
          <div>
            <div className="text-[11px] font-sans text-slate-500">Perlu Diantar</div>
            <div className="text-xl font-bold text-blue-700">{activeTasks.length}</div>
          </div>
          <div>
            <div className="text-[11px] font-sans text-slate-500">Sudah Diantar</div>
            <div className="text-xl font-bold text-emerald-700">{sentOrDone.length}</div>
          </div>
          <a
            href={supportWaLink(
              supportPhone,
              `Halo Admin Hamra Exchange, saya ${user.name} (Pengirim) ingin koordinasi pengantaran.`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 font-sans text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            WhatsApp Admin
          </a>
          <button
            type="button"
            onClick={async () => {
              try {
                await exportSenderReportPdf(user, orders, businessName || 'Hamra Exchange');
                notify('Rekap tugas pengiriman PDF diunduh.', 'success');
              } catch {
                notify('Gagal membuat file PDF.', 'error');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 font-sans text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            Rekap PDF
          </button>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Perlu Diantar ({activeTasks.length})</h2>
        {activeTasks.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            Tidak ada pesanan yang perlu diantar saat ini.
          </div>
        ) : (
          <div className="space-y-3">
            {activeTasks.map((o) => (
              <OrderCard
                key={o.id}
                order={o}
                role="pengirim"
                businessName={businessName}
                supportPhone={supportPhone}
                onOpenSenderProofUpload={(ord) => {
                  setProof(null);
                  setUploadOrder(ord);
                }}
                onOpenChat={(ord) => setChatOrder(ord)}
                onOpenLiveLocation={(ord) => setMapOrder(ord)}
              />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Sudah Diantar ({sentOrDone.length})</h2>
        {sentOrDone.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
            Belum ada pengiriman selesai.
          </div>
        ) : (
          <div className="space-y-3">
            {sentOrDone.map((o) => (
              <OrderCard
                key={o.id}
                order={o}
                role="pengirim"
                businessName={businessName}
                supportPhone={supportPhone}
                onViewProof={(ord) => setViewProofOrder(ord)}
                onOpenChat={(ord) => setChatOrder(ord)}
                onOpenLiveLocation={(ord) => setMapOrder(ord)}
              />
            ))}
          </div>
        )}
      </section>

      {uploadOrder && (
        <Modal
          title="Unggah Bukti Penyerahan"
          subtitle={`Order ${uploadOrder.id} · Penerima: ${uploadOrder.customerName}`}
          onClose={() => {
            setUploadOrder(null);
            setProof(null);
          }}
        >
          <div className="space-y-4">
            <label className="flex flex-col items-center justify-center p-6 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-blue-500 cursor-pointer transition-colors text-center">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
              />
              {compressing ? (
                <div className="flex items-center gap-2 text-sm text-slate-600">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Memproses foto...</span>
                </div>
              ) : proof ? (
                <div className="space-y-2">
                  <img
                    src={proof.dataUrl}
                    alt="Pratinjau bukti penyerahan"
                    className="max-h-52 rounded-lg border border-slate-200 mx-auto"
                  />
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" />
                    Foto siap dikirim · Klik untuk ganti
                  </div>
                </div>
              ) : (
                <>
                  <Camera className="w-7 h-7 text-slate-400 mb-2" />
                  <span className="text-sm font-medium text-slate-800">Ambil atau pilih foto bukti penyerahan</span>
                  <span className="text-xs text-slate-500 mt-0.5">Wajib diunggah sebelum status diubah ke Terkirim</span>
                </>
              )}
            </label>

            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => {
                  setUploadOrder(null);
                  setProof(null);
                }}
                className="px-4 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!proof || submitting}
                onClick={handleConfirmSent}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Konfirmasi Terkirim
              </button>
            </div>
          </div>
        </Modal>
      )}

      {viewProofOrder?.senderProofId && (
        <ProofViewerModal
          proofId={viewProofOrder.senderProofId}
          title={`Bukti Penyerahan — ${viewProofOrder.id}`}
          meta={`Penerima: ${viewProofOrder.customerName}`}
          onClose={() => setViewProofOrder(null)}
        />
      )}

      {chatOrder && (
        <OrderChatModal
          order={chatOrder}
          user={user}
          initialChannel="delivery"
          onClose={() => setChatOrder(null)}
          onOpenLiveLocation={
            chatOrder.status === 'processing' || chatOrder.status === 'sent'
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
    </div>
  );
}
