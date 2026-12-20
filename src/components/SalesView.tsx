import { useMemo, useState, type FormEvent } from 'react';
import { FileDown, Loader2, MessageCircle, Search, Trash2, UserPlus, Users } from 'lucide-react';
import type {
  CustomerRecord,
  GlobalSettings,
  OrderRecord,
  OrderStatus,
  StaffDirectoryEntry,
  StaffInviteRecord,
  UserProfile,
} from '../types';
import { buildLoginInviteMessage, fmtIDR, supportWaLink, waLink } from '../lib/format';
import { exportSalesReportPdf } from '../lib/pdf';
import {
  assignSenderAndPrepareBySales,
  deleteStaffInvite,
  registerBuyerByStaff,
  updateOrderNotesBySales,
  updateOrderTermDeposit,
  type TermDepositInput,
} from '../lib/services';
import { extractFriendlyError } from '../firebase';
import { useToast } from './ToastProvider';
import { OrderForm } from './OrderForm';
import { OrderCard } from './OrderCard';
import { Modal, ProofViewerModal } from './Modal';
import { OrderStatusBadge } from './StatusBadge';
import { CashSarBanner } from './CashSarBanner';
import { OrderChatModal } from './OrderChatModal';
import { LiveLocationModal } from './LiveLocationModal';

interface SalesViewProps {
  user: UserProfile;
  orders: OrderRecord[];
  customers: CustomerRecord[];
  staffList: StaffDirectoryEntry[];
  buyerInvites: StaffInviteRecord[];
  settings: GlobalSettings | null;
}

export function SalesView({ user, orders, customers, staffList, buyerInvites, settings }: SalesViewProps) {
  const { notify } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unassigned' | OrderStatus>('all');
  const [proofOrder, setProofOrder] = useState<OrderRecord | null>(null);
  const [chatOrder, setChatOrder] = useState<OrderRecord | null>(null);
  const [mapOrder, setMapOrder] = useState<OrderRecord | null>(null);

  // Add buyer modal (PIC / Agen can ONLY register buyers)
  const [showAddBuyer, setShowAddBuyer] = useState(false);
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [buyerNotes, setBuyerNotes] = useState('');
  const [savingBuyer, setSavingBuyer] = useState(false);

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

  const handleAssignSender = async (order: OrderRecord, sender: StaffDirectoryEntry) => {
    try {
      await assignSenderAndPrepareBySales(user, order, sender);
      notify(`Pesanan ${order.id} disiapkan & ditugaskan ke ${sender.name}.`, 'success');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    }
  };

  const handleUpdateTermDeposit = async (order: OrderRecord, input: TermDepositInput) => {
    try {
      await updateOrderTermDeposit(user, order, input);
      notify(
        input.isTermDeposit
          ? `Deposit Berjangka pesanan ${order.id} disimpan.`
          : `Deposit Berjangka pesanan ${order.id} dinonaktifkan.`,
        'success'
      );
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    }
  };

  const handleRegisterBuyer = async (e: FormEvent) => {
    e.preventDefault();
    if (savingBuyer) return;
    setSavingBuyer(true);
    try {
      const res = await registerBuyerByStaff(
        user,
        {
          name: buyerName,
          phone: buyerPhone,
          email: buyerEmail.trim() || undefined,
          notes: buyerNotes.trim() || undefined,
        },
        buyerInvites
      );
      if (res.inviteCreated) {
        notify(
          `Pembeli ${buyerName.trim()} tersimpan & email login ${buyerEmail.trim().toLowerCase()} diaktifkan.`,
          'success'
        );
      } else {
        notify(
          res.customerExisted
            ? `Data pembeli ${buyerName.trim()} diperbarui.`
            : `Pembeli ${buyerName.trim()} berhasil ditambahkan.`,
          'success'
        );
      }
      setShowAddBuyer(false);
      setBuyerName('');
      setBuyerPhone('');
      setBuyerEmail('');
      setBuyerNotes('');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSavingBuyer(false);
    }
  };

  const handleDeleteBuyerInvite = async (inv: StaffInviteRecord) => {
    if (!window.confirm(`Hapus akses login pembeli ${inv.name} (${inv.email})?`)) return;
    try {
      await deleteStaffInvite(user, inv);
      notify('Undangan login pembeli dihapus.', 'info');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    }
  };

  const commissionEnabled = Boolean(settings?.commissionEnabled);
  const commRate = settings?.commissionRate ?? 1;
  const defaultKurs = settings?.defaultKurs ?? 4865;
  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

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
      if (statusFilter === 'unassigned') {
        if (o.salesId !== 'unassigned') return false;
      } else if (statusFilter !== 'all' && o.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.buyerPhone.includes(q)
      );
    });
  }, [orders, search, statusFilter]);

  const unassignedCount = useMemo(
    () => orders.filter((o) => o.salesId === 'unassigned').length,
    [orders]
  );

  const myCustomers = useMemo(() => {
    const map = new Map<
      string,
      {
        record?: CustomerRecord;
        name: string;
        phone: string;
        email?: string | null;
        orderCount: number;
        completedCount: number;
        lastOrder?: OrderRecord;
      }
    >();
    for (const c of customers) {
      if (c.assignedSalesId === user.uid || c.createdBy === user.uid) {
        map.set(c.id, {
          record: c,
          name: c.name,
          phone: c.phone,
          email: c.email,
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

  const adminWaHref = settings?.supportPhone
    ? waLink(
        settings.supportPhone,
        `Halo Admin Hamra Exchange, saya ${user.name} (PIC / Agen) ingin koordinasi terkait pesanan / akun pembeli.`
      )
    : null;

  return (
    <div className="space-y-6">
      <CashSarBanner settings={settings} role="sales" />

      {/* KPI Strip */}
      <div className="bg-slate-900 text-white rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <div>
            <p className="text-xs text-slate-400">Performa PIC / Agen</p>
            <h1 className="text-xl font-bold mt-0.5">{user.name}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {commissionEnabled && (
              <div className="text-xs text-slate-300 font-mono mr-1">
                Tarif Komisi: <strong className="text-emerald-400">{commRate}%</strong>
              </div>
            )}
            {adminWaHref && (
              <a
                href={adminWaHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-300 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Hubungi Admin
              </a>
            )}
            <button
              type="button"
              onClick={() => setShowAddBuyer(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Tambah Pembeli
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await exportSalesReportPdf(
                    user,
                    filteredOrders,
                    commRate,
                    settings?.businessName || 'Hamra Exchange',
                    commissionEnabled
                  );
                  notify(
                    commissionEnabled
                      ? 'Laporan pesanan & komisi PIC / Agen PDF diunduh.'
                      : 'Laporan pesanan PIC / Agen PDF diunduh.',
                    'success'
                  );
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

        <div className={`grid grid-cols-2 sm:grid-cols-3 ${commissionEnabled ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-4`}>
          <Stat label="Total Order" value={String(stats.total)} />
          <Stat label="Menunggu" value={String(stats.pending)} accent="text-amber-400" />
          <Stat label="Diproses" value={String(stats.processing)} accent="text-blue-400" />
          <Stat label="Selesai" value={String(stats.completed)} accent="text-emerald-400" />
          <Stat label="Volume Selesai" value={fmtIDR(stats.volumeIdr)} mono />
          {commissionEnabled && (
            <Stat label={`Komisi (${commRate}%)`} value={fmtIDR(stats.commissionIdr)} accent="text-emerald-400" mono />
          )}
        </div>
      </div>

      {/* Create Order with Auto-Register Buyer */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="mb-5">
          <h2 className="text-base font-semibold text-slate-900">Siapkan / Buat Pesanan</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Pilih pengirim sesuai ketersediaan Cash SAR, atau aktifkan sistem Deposit Berjangka sesuai kesepakatan dengan pembeli.
          </p>
        </div>
        <OrderForm
          actor={user}
          customers={customers}
          staffList={staffList}
          defaultKurs={defaultKurs}
          costKurs={typeof settings?.costKurs === 'number' ? settings.costKurs : null}
        />
      </section>

      {/* Orders List */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">
            Pesanan Saya ({filteredOrders.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 min-w-[160px] sm:flex-initial">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari order / nama / WA..."
                className="h-9 pl-9 pr-3 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 w-full sm:w-52"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'unassigned' | OrderStatus)}
              className="h-9 px-3 rounded-lg border border-slate-300 text-xs font-medium bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            >
              <option value="all">Semua Pesanan</option>
              <option value="unassigned">
                Baru dari Pembeli{unassignedCount > 0 ? ` (${unassignedCount})` : ''}
              </option>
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
                staffList={staffList}
                cashSarBalance={settings?.cashSarBalance ?? 0}
                businessName={settings?.businessName}
                supportPhone={settings?.supportPhone}
                onAssignSender={handleAssignSender}
                onUpdateTermDeposit={handleUpdateTermDeposit}
                onViewProof={(o) => setProofOrder(o)}
                onOpenChat={(o) => setChatOrder(o)}
                onOpenLiveLocation={(o) => setMapOrder(o)}
                onUpdateSalesNotes={handleUpdateNotes}
              />
            ))}
          </div>
        )}
      </section>

      {/* Buyer Login Invitations managed by this PIC / Agen */}
      {buyerInvites.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Undangan Login Pembeli ({buyerInvites.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pembeli dengan email di bawah ini dapat masuk menggunakan Google. Kirim tautan akses melalui WhatsApp.
            </p>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs min-w-[580px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-2.5 px-4">Pembeli &amp; Email</th>
                  <th className="py-2.5 px-4">WhatsApp</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {buyerInvites.map((inv) => {
                  const sendHref = supportWaLink(
                    inv.phone,
                    buildLoginInviteMessage(inv.name, inv.email, 'Pembeli', appUrl)
                  );
                  return (
                    <tr key={inv.email} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900">{inv.name}</div>
                        <div className="text-[11px] text-slate-500">{inv.email}</div>
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">{inv.phone || '—'}</td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={sendHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            Kirim Akses WA
                          </a>
                          <button
                            type="button"
                            onClick={() => handleDeleteBuyerInvite(inv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100"
                          >
                            <Trash2 className="w-3 h-3" />
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Auto-Registered Buyer Directory */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-500" />
            <h2 className="text-base font-semibold text-slate-900">Pelanggan Saya ({myCustomers.length})</h2>
          </div>
          <button
            type="button"
            onClick={() => setShowAddBuyer(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Tambah Pembeli
          </button>
        </div>
        {myCustomers.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl">
            Pelanggan baru akan muncul otomatis di sini setelah ditambahkan atau setelah pembelian pertama dicatat.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs min-w-[660px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-3 px-4">Pembeli</th>
                  <th className="py-3 px-4">WhatsApp</th>
                  <th className="py-3 px-4">Email Login</th>
                  <th className="py-3 px-4">Sumber Data</th>
                  <th className="py-3 px-4 text-right">Order</th>
                  <th className="py-3 px-4 text-right">Selesai</th>
                  <th className="py-3 px-4">Status Terakhir</th>
                  <th className="py-3 px-4 text-right">Kontak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myCustomers.map((c) => {
                  const link = waLink(c.phone, `Halo ${c.name}, saya ${user.name} (PIC / Agen) dari Hamra Exchange.`);
                  return (
                    <tr key={c.phone} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">{c.name}</td>
                      <td className="py-3 px-4 font-mono text-slate-600 tabular-nums">{c.phone}</td>
                      <td className="py-3 px-4 text-slate-600">{c.email || '—'}</td>
                      <td className="py-3 px-4 text-slate-600">
                        {c.record?.autoRegistered ? 'Otomatis Order Pertama' : 'Input Manual'}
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

      {showAddBuyer && (
        <Modal
          title="Tambah Pembeli Baru"
          subtitle="PIC / Agen hanya dapat mendaftarkan akun pembeli. Untuk staf (PIC / Agen atau Pengirim), hubungi Admin."
          onClose={() => setShowAddBuyer(false)}
          maxWidthClass="max-w-md"
        >
          <form onSubmit={handleRegisterBuyer} className="space-y-3.5">
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">Nama Lengkap Pembeli *</span>
              <input
                type="text"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="Contoh: Ahmad Ufuq"
                maxLength={100}
                required
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">No. WhatsApp Pembeli *</span>
              <input
                type="tel"
                inputMode="tel"
                value={buyerPhone}
                onChange={(e) => setBuyerPhone(e.target.value)}
                placeholder="08xxxxxxxxxx"
                maxLength={22}
                required
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">Email Google Pembeli (opsional)</span>
              <input
                type="email"
                inputMode="email"
                value={buyerEmail}
                onChange={(e) => setBuyerEmail(e.target.value)}
                placeholder="pembeli@gmail.com (agar bisa login)"
                maxLength={200}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">Catatan (opsional)</span>
              <input
                type="text"
                value={buyerNotes}
                onChange={(e) => setBuyerNotes(e.target.value)}
                placeholder="Catatan pembeli"
                maxLength={500}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddBuyer(false)}
                className="px-4 py-2 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingBuyer}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {savingBuyer && <Loader2 className="w-4 h-4 animate-spin" />}
                {savingBuyer ? 'Menyimpan...' : 'Simpan Pembeli'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {proofOrder?.senderProofId && (
        <ProofViewerModal
          proofId={proofOrder.senderProofId}
          title={`Bukti Penyerahan — ${proofOrder.id}`}
          meta={`Penerima: ${proofOrder.customerName}`}
          onClose={() => setProofOrder(null)}
        />
      )}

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
