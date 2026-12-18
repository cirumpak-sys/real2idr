import { useMemo, useState } from 'react';
import { FileDown, MessageCircle, Search, Users } from 'lucide-react';
import type { CustomerRecord, GlobalSettings, OrderRecord, OrderStatus, UserProfile } from '../types';
import { fmtIDR, waLink } from '../lib/format';
import { exportSalesReportPdf } from '../lib/pdf';
import { updateOrderNotesBySales } from '../lib/services';
import { extractFriendlyError } from '../firebase';
import { useToast } from './ToastProvider';
import { OrderForm } from './OrderForm';
import { OrderCard } from './OrderCard';
import { ProofViewerModal } from './Modal';
import { OrderStatusBadge } from './StatusBadge';

interface SalesViewProps {
  user: UserProfile;
  orders: OrderRecord[];
  customers: CustomerRecord[];
  settings: GlobalSettings | null;
}

export function SalesView({ user, orders, customers, settings }: SalesViewProps) {
  const { notify } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [proofOrder, setProofOrder] = useState<OrderRecord | null>(null);

  const handleUpdateNotes = async (
    order: OrderRecord,
    fields: { tujuan: string; reservasi: string; ongkir: string; keterangan: string }
  ) => {
    try {
      await updateOrderNotesBySales(user, order, fields);
      notify(`Catatan pesanan ${order.id} diperbarui.`, 'success');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    }
  };

  const commRate = settings?.commissionRate ?? 1;
  const defaultKurs = settings?.defaultKurs ?? 4865;

  const stats = useMemo(() => {
    const completed = orders.filter((o) => o.status === 'completed');
    const volumeIdr = completed.reduce((sum, o) => sum + Number(o.equivalentIdr || 0), 0);
    return {
      total: orders.length,
      pending: orders.filter((o) => o.status === 'pending').length,
      processing: orders.filter((o) => o.status === 'processing').length,
      sent: orders.filter((o) => o.status === 'sent').length,
      completed: completed.length,
      volumeIdr,
      commissionIdr: Math.round((volumeIdr * commRate) / 100),
    };
  }, [orders, commRate]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.buyerPhone.includes(q)
      );
    });
  }, [orders, search, statusFilter]);

  const myCustomers = useMemo(() => {
    const map = new Map<string, { record?: CustomerRecord; name: string; phone: string; orderCount: number; completedCount: number; lastOrder?: OrderRecord }>();
    for (const c of customers) {
      if (c.assignedSalesId === user.uid || c.createdBy === user.uid) {
        map.set(c.id, {
          record: c,
          name: c.name,
          phone: c.phone,
          orderCount: 0,
          completedCount: 0,
        });
      }
    }
    for (const o of orders) {
      const entry = map.get(o.customerId) || {
        name: o.customerName,
        phone: o.buyerPhone,
        orderCount: 0,
        completedCount: 0,
      };
      entry.orderCount += 1;
      if (o.status === 'completed') entry.completedCount += 1;
      if (!entry.lastOrder) entry.lastOrder = o;
      map.set(o.customerId, entry);
    }
    return Array.from(map.values());
  }, [customers, orders, user.uid]);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="bg-slate-900 text-white rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <div>
            <p className="text-xs text-slate-400">Performa Sales</p>
            <h1 className="text-xl font-bold mt-0.5">{user.name}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-xs text-slate-300 font-mono">
              Tarif Komisi: <strong className="text-emerald-400">{commRate}%</strong>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await exportSalesReportPdf(
                    user,
                    filteredOrders,
                    commRate,
                    settings?.businessName || 'Hamra Exchange'
                  );
                  notify('Laporan pesanan & komisi PDF diunduh.', 'success');
                } catch {
                  notify('Gagal membuat file PDF.', 'error');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              Unduh PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <Stat label="Total Order" value={String(stats.total)} />
          <Stat label="Menunggu" value={String(stats.pending)} accent="text-amber-400" />
          <Stat label="Diproses" value={String(stats.processing)} accent="text-blue-400" />
          <Stat label="Selesai" value={String(stats.completed)} accent="text-emerald-400" />
          <Stat label="Volume Selesai" value={fmtIDR(stats.volumeIdr)} mono />
          <Stat label={`Komisi (${commRate}%)`} value={fmtIDR(stats.commissionIdr)} accent="text-emerald-400" mono />
        </div>
      </div>

      {/* Create Order with Auto-Register Buyer */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="mb-5">
          <h2 className="text-base font-semibold text-slate-900">Buat Pesanan Baru</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Masukkan nomor WhatsApp pembeli. Jika belum terdaftar, sistem akan otomatis menambahkannya saat pesanan pertama disimpan.
          </p>
        </div>
        <OrderForm actor={user} customers={customers} staffList={[]} defaultKurs={defaultKurs} />
      </section>

      {/* Orders List */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">
            Pesanan Saya ({filteredOrders.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari order / nama / WA..."
                className="h-9 pl-9 pr-3 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-blue-600 w-52"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
              className="h-9 px-3 rounded-lg border border-slate-300 text-xs font-medium bg-white focus:outline-none focus:border-blue-600"
            >
              <option value="all">Semua Status</option>
              <option value="pending">Menunggu</option>
              <option value="processing">Diproses</option>
              <option value="sent">Terkirim</option>
              <option value="completed">Selesai</option>
              <option value="cancelled">Dibatalkan</option>
            </select>
          </div>
        </div>

        {filteredOrders.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl">
            Belum ada pesanan yang sesuai filter.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredOrders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                role="sales"
                businessName={settings?.businessName}
                onViewProof={(o) => setProofOrder(o)}
                onUpdateSalesNotes={handleUpdateNotes}
              />
            ))}
          </div>
        )}
      </section>

      {/* Auto-Registered Buyer Directory */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-4">
          <Users className="w-4 h-4 text-slate-500" />
          <h2 className="text-base font-semibold text-slate-900">Pelanggan Saya ({myCustomers.length})</h2>
        </div>
        {myCustomers.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl">
            Pelanggan baru akan muncul otomatis di sini setelah pembelian pertama dicatat.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs min-w-[600px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-3 px-4">Pembeli</th>
                  <th className="py-3 px-4">WhatsApp</th>
                  <th className="py-3 px-4">Sumber Data</th>
                  <th className="py-3 px-4 text-right">Order</th>
                  <th className="py-3 px-4 text-right">Selesai</th>
                  <th className="py-3 px-4">Status Terakhir</th>
                  <th className="py-3 px-4 text-right">Kontak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myCustomers.map((c) => {
                  const link = waLink(c.phone, `Halo ${c.name}, saya ${user.name} dari Hamra Exchange.`);
                  return (
                    <tr key={c.phone} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">{c.name}</td>
                      <td className="py-3 px-4 font-mono text-slate-600 tabular-nums">{c.phone}</td>
                      <td className="py-3 px-4 text-slate-600">
                        {c.record?.autoRegistered ? 'Otomatis Order Pertama' : 'Terdaftar'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{c.orderCount}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                        {c.completedCount}
                      </td>
                      <td className="py-3 px-4">
                        {c.lastOrder ? <OrderStatusBadge status={c.lastOrder.status} /> : '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {link ? (
                          <a
                            href={link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            Chat
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {proofOrder?.senderProofId && (
        <ProofViewerModal
          proofId={proofOrder.senderProofId}
          title={`Bukti Penyerahan — ${proofOrder.id}`}
          meta={`Penerima: ${proofOrder.customerName}`}
          onClose={() => setProofOrder(null)}
        />
      )}
    </div>
  );
}

function Stat({ label, value, accent = 'text-white', mono = false }: { label: string; value: string; accent?: string; mono?: boolean }) {
  return (
    <div className="bg-slate-800/70 border border-slate-700/80 rounded-xl p-3.5">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className={`text-lg font-bold mt-1 tabular-nums truncate ${accent} ${mono ? 'font-mono text-base' : ''}`}>
        {value}
      </div>
    </div>
  );
}
