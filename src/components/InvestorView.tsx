import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Clock,
  MessageCircle,
  Percent,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  STATUS_META,
  type GlobalSettings,
  type OrderRecord,
  type UserProfile,
} from '../types';
import { fmtIDR, fmtNum, fmtSAR, supportWaLink, toMillis } from '../lib/format';
import { CashSarBanner } from './CashSarBanner';

interface InvestorViewProps {
  user: UserProfile;
  orders: OrderRecord[];
  settings: GlobalSettings | null;
  supportPhone?: string;
}

interface OrderProfitRow {
  order: OrderRecord;
  effectiveCostKurs: number;
  grossProfitIdr: number;
  commissionCostIdr: number;
  netProfitIdr: number;
  investorProfitIdr: number;
  isCostConfigured: boolean;
}

export function InvestorView({
  user,
  orders,
  settings,
  supportPhone,
}: InvestorViewProps) {
  const capitalIdr = Math.max(0, Number(user.investorCapitalIdr ?? 0));
  const sharePercent = Math.min(100, Math.max(0, Number(user.investorSharePercent ?? 0)));
  const globalCostKurs = Number(settings?.costKurs ?? 0);
  const commissionEnabled = Boolean(settings?.commissionEnabled);
  const commissionRate = commissionEnabled ? Number(settings?.commissionRate ?? 0) : 0;

  const analysis = useMemo(() => {
    const activeNonCancelled = orders.filter((o) => o.status !== 'cancelled');
    const completedOrders = orders.filter((o) => o.status === 'completed');
    const processingOrders = orders.filter((o) => o.status === 'processing' || o.status === 'sent');
    const pendingOrders = orders.filter((o) => o.status === 'pending');

    const computeRow = (order: OrderRecord): OrderProfitRow => {
      const orderCost = Number(order.costKurs ?? 0);
      const effectiveCost =
        orderCost >= 100 ? orderCost : globalCostKurs >= 100 ? globalCostKurs : order.kurs;
      const isCostConfigured = orderCost >= 100 || globalCostKurs >= 100;
      const spreadPerSar = order.kurs - effectiveCost;
      const grossProfitIdr = Math.round(spreadPerSar * Number(order.equivalentSar || 0));
      const commissionCostIdr = commissionEnabled
        ? Math.round((Number(order.equivalentIdr || 0) * commissionRate) / 100)
        : 0;
      const netProfitIdr = grossProfitIdr - commissionCostIdr;
      const investorProfitIdr = Math.round((netProfitIdr * sharePercent) / 100);
      return {
        order,
        effectiveCostKurs: effectiveCost,
        grossProfitIdr,
        commissionCostIdr,
        netProfitIdr,
        investorProfitIdr,
        isCostConfigured,
      };
    };

    const realizedRows = completedOrders.map(computeRow);
    const projectedRows = [...processingOrders, ...pendingOrders].map(computeRow);
    const allRows = activeNonCancelled.map(computeRow);

    const totalCompletedVolumeIdr = completedOrders.reduce(
      (s, o) => s + Number(o.equivalentIdr || 0),
      0
    );
    const totalCompletedSar = completedOrders.reduce(
      (s, o) => s + Number(o.equivalentSar || 0),
      0
    );

    const realizedGrossProfit = realizedRows.reduce((s, r) => s + r.grossProfitIdr, 0);
    const realizedCommission = realizedRows.reduce((s, r) => s + r.commissionCostIdr, 0);
    const realizedNetProfit = realizedRows.reduce((s, r) => s + r.netProfitIdr, 0);
    const realizedInvestorShare = realizedRows.reduce((s, r) => s + r.investorProfitIdr, 0);

    const projectedNetProfit = projectedRows.reduce((s, r) => s + r.netProfitIdr, 0);
    const projectedInvestorShare = projectedRows.reduce((s, r) => s + r.investorProfitIdr, 0);

    const missingCostCount = allRows.filter((r) => !r.isCostConfigured).length;
    const roiPercent = capitalIdr > 0 ? (realizedInvestorShare / capitalIdr) * 100 : 0;

    // Group realized profit chronologically by date for trend chart
    const dailyMap = new Map<string, { label: string; sortTs: number; labaBersih: number; porsiInvestor: number; omset: number }>();
    for (const r of realizedRows) {
      const key = r.order.date || 'Lainnya';
      const ts = toMillis(r.order.createdAt);
      const existing = dailyMap.get(key);
      if (existing) {
        existing.labaBersih += r.netProfitIdr;
        existing.porsiInvestor += r.investorProfitIdr;
        existing.omset += Number(r.order.equivalentIdr || 0);
        if (ts > 0 && (existing.sortTs === 0 || ts < existing.sortTs)) {
          existing.sortTs = ts;
        }
      } else {
        dailyMap.set(key, {
          label: key,
          sortTs: ts,
          labaBersih: r.netProfitIdr,
          porsiInvestor: r.investorProfitIdr,
          omset: Number(r.order.equivalentIdr || 0),
        });
      }
    }
    const chartData = Array.from(dailyMap.values())
      .sort((a, b) => a.sortTs - b.sortTs)
      .slice(-14);

    return {
      completedCount: completedOrders.length,
      processingCount: processingOrders.length,
      pendingCount: pendingOrders.length,
      cancelledCount: orders.filter((o) => o.status === 'cancelled').length,
      totalCompletedVolumeIdr,
      totalCompletedSar,
      realizedGrossProfit,
      realizedCommission,
      realizedNetProfit,
      realizedInvestorShare,
      projectedNetProfit,
      projectedInvestorShare,
      roiPercent,
      missingCostCount,
      chartData,
      ledgerRows: allRows.slice(0, 50),
    };
  }, [orders, globalCostKurs, commissionEnabled, commissionRate, sharePercent, capitalIdr]);

  const adminWa = supportWaLink(
    supportPhone,
    `Halo Admin Hamra Exchange, saya Investor *${user.name}* ingin menanyakan laporan bagi hasil & kurs modal terkini.`
  );

  const isProfitPositive = analysis.realizedInvestorShare >= 0;
  const activeKurs = Math.max(0, Number(settings?.defaultKurs ?? 4865));

  return (
    <div className="space-y-6">
      <CashSarBanner settings={settings} role="investor" />

      {/* Hero Summary Card */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 flex flex-wrap items-center justify-between gap-5">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
            <Briefcase className="w-3.5 h-3.5" />
            <span>Portofolio Investor Real-Time</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-3xl sm:text-4xl font-bold font-mono tabular-nums tracking-tight">
              {fmtIDR(analysis.realizedInvestorShare)}
            </span>
            {activeKurs > 0 && (
              <span className="text-sm font-mono tabular-nums text-slate-300">
                ≈ {fmtSAR(analysis.realizedInvestorShare / activeKurs)}
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              {isProfitPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
              Porsi Bagi Hasil ({sharePercent}%)
            </span>
          </div>
          <div className="text-xs text-slate-300 mt-2 flex flex-wrap gap-x-3 gap-y-1">
            <span>
              Modal Terdaftar: <strong className="font-mono text-white">{fmtIDR(capitalIdr)}</strong>
            </span>
            {capitalIdr > 0 && (
              <span>
                ROI Realisasi:{' '}
                <strong className={`font-mono ${analysis.roiPercent >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {analysis.roiPercent.toFixed(2)}%
                </strong>
              </span>
            )}
            <span>
              Est. Potensi Berjalan:{' '}
              <strong className="font-mono text-blue-300">{fmtIDR(analysis.projectedInvestorShare)}</strong>
            </span>
          </div>
        </div>

        <a
          href={adminWa}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
        >
          <MessageCircle className="w-4 h-4" />
          Hubungi Admin via WA
        </a>
      </div>

      {/* Warning if Cost Rate or Share Percent not configured yet */}
      {(globalCostKurs < 100 || sharePercent === 0) && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5 leading-relaxed">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            {globalCostKurs < 100 && (
              <p>
                <strong>Kurs Modal / Beli belum diatur Admin.</strong> Perhitungan margin keuntungan saat ini menggunakan selisih 0 sampai Admin menetapkan Kurs Modal di menu Pengaturan.
              </p>
            )}
            {sharePercent === 0 && (
              <p>
                <strong>Persentase bagi hasil Anda masih 0%.</strong> Minta Admin mengatur porsi bagi hasil (%) di menu Pengguna &amp; Akses.
              </p>
            )}
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Laba Bersih Usaha (Selesai)</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className={`text-xl font-bold font-mono tabular-nums mt-2 ${analysis.realizedNetProfit >= 0 ? 'text-slate-900' : 'text-rose-700'}`}>
            {fmtIDR(analysis.realizedNetProfit)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Kotor {fmtIDR(analysis.realizedGrossProfit)}
            {commissionEnabled ? ` · Komisi -${fmtIDR(analysis.realizedCommission)}` : ''}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Omset Selesai</span>
            <BarChart3 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-2">
            {fmtIDR(analysis.totalCompletedVolumeIdr)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            Volume: {fmtSAR(analysis.totalCompletedSar)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Kurs Jual / Modal Aktif</span>
            <Percent className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-2">
            {fmtIDR(Number(settings?.defaultKurs ?? 4865))}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            Modal: {globalCostKurs >= 100 ? fmtIDR(globalCostKurs) : 'Belum diatur'}
            {globalCostKurs >= 100 && (
              <span className="text-emerald-700 font-semibold">
                {' '}· Spread {fmtIDR(Number(settings?.defaultKurs ?? 0) - globalCostKurs)}/SAR
              </span>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Ringkasan Transaksi</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-2">
            {analysis.completedCount} Selesai
          </div>
          <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3 text-amber-600" />
              {analysis.pendingCount} Menunggu
            </span>
            <span>· {analysis.processingCount} Diproses</span>
          </div>
        </div>
      </div>

      {/* Profit Trend Chart */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Tren Keuntungan Realisasi (Real-Time)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Perbandingan laba bersih usaha vs porsi keuntungan Anda dari pesanan yang telah selesai.
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-800" />
              Laba Bersih
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
              Porsi Anda ({sharePercent}%)
            </span>
          </div>
        </div>

        {analysis.chartData.length === 0 ? (
          <div className="h-56 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
            Belum ada pesanan berstatus Selesai untuk ditampilkan pada grafik.
          </div>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analysis.chartData} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickFormatter={(v) => `${Math.round(Number(v) / 1000)}rb`}
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    fmtIDR(Number(value || 0)),
                    name === 'porsiInvestor' ? 'Porsi Investor' : 'Laba Bersih Usaha',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="labaBersih"
                  stroke="#1e293b"
                  fill="#cbd5e1"
                  fillOpacity={0.35}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="porsiInvestor"
                  stroke="#059669"
                  fill="#a7f3d0"
                  fillOpacity={0.45}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Sanitized Order Profit Ledger (No Customer PII / Bank Proofs) */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Rincian Margin Pesanan (Real-Time)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Menampilkan hingga 50 pesanan aktif/selesai terbaru tanpa membuka data pribadi pembeli.
            </p>
          </div>
          {analysis.missingCostCount > 0 && (
            <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
              {analysis.missingCostCount} order memakai estimasi spread 0
            </span>
          )}
        </div>

        {analysis.ledgerRows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada pesanan tercatat di sistem.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[820px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-3 px-4">Order</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Volume SAR</th>
                  <th className="py-3 px-4 text-right">Nilai IDR</th>
                  <th className="py-3 px-4 text-right">Kurs Jual / Modal</th>
                  <th className="py-3 px-4 text-right">Laba Bersih</th>
                  <th className="py-3 px-4 text-right">Porsi Anda ({sharePercent}%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analysis.ledgerRows.map((row) => {
                  const statusMeta = STATUS_META[row.order.status];
                  return (
                    <tr key={row.order.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-slate-900">{row.order.id}</div>
                        <div className="text-[11px] text-slate-500">{row.order.date}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-medium ${statusMeta.badgeClass}`}>
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                        {fmtSAR(row.order.equivalentSar)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {fmtIDR(row.order.equivalentIdr)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                        {fmtNum(row.order.kurs)} / {row.isCostConfigured ? fmtNum(row.effectiveCostKurs) : '—'}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                          row.netProfitIdr >= 0 ? 'text-slate-900' : 'text-rose-700'
                        }`}
                      >
                        {fmtIDR(row.netProfitIdr)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-bold tabular-nums ${
                          row.investorProfitIdr >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {fmtIDR(row.investorProfitIdr)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
