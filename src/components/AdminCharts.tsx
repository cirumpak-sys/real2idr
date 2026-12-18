import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { OrderRecord } from '../types';
import { fmtIDR, toMillis } from '../lib/format';

type ChartPeriod = 'week' | 'month';
type ChartType = 'bar' | 'line' | 'area' | 'donut';

const PALETTE = ['#059669', '#2563eb', '#d97706', '#4f46e5', '#0891b2', '#64748b'];

export function AdminVolumeChart({ orders }: { orders: OrderRecord[] }) {
  const [period, setPeriod] = useState<ChartPeriod>('week');
  const [chartType, setChartType] = useState<ChartType>('bar');

  const data = useMemo(() => {
    const now = new Date();
    const valid = orders.filter((o) => o.status !== 'cancelled');
    const items: { label: string; value: number }[] = [];

    if (period === 'week') {
      for (let i = 3; i >= 0; i--) {
        const start = new Date(now);
        start.setDate(now.getDate() - (i * 7 + 6));
        start.setHours(0, 0, 0, 0);
        const end = new Date(now);
        end.setDate(now.getDate() - i * 7);
        end.setHours(23, 59, 59, 999);
        const sum = valid
          .filter((o) => {
            const ms = toMillis(o.createdAt);
            return ms >= start.getTime() && ms <= end.getTime();
          })
          .reduce((s, o) => s + Number(o.equivalentIdr || 0), 0);
        items.push({ label: `Minggu ${4 - i}`, value: Math.round(sum) });
      }
    } else {
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const start = d.getTime();
        const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999).getTime();
        const sum = valid
          .filter((o) => {
            const ms = toMillis(o.createdAt);
            return ms >= start && ms <= end;
          })
          .reduce((s, o) => s + Number(o.equivalentIdr || 0), 0);
        items.push({ label: monthNames[d.getMonth()], value: Math.round(sum) });
      }
    }
    return items;
  }, [orders, period]);

  const totalVolume = data.reduce((s, d) => s + d.value, 0);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setPeriod('week')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
              period === 'week' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Mingguan
          </button>
          <button
            type="button"
            onClick={() => setPeriod('month')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
              period === 'month' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Bulanan
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['bar', 'line', 'area', 'donut'] as ChartType[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setChartType(t)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                chartType === t ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="h-56 w-full">
        {totalVolume === 0 && chartType === 'donut' ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500">
            Belum ada volume transaksi pada periode ini.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            {chartType === 'bar' ? (
              <BarChart data={data}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} width={64} tickFormatter={(v) => `${Math.round(v / 1_000_000)}jt`} />
                <Tooltip formatter={(val: unknown) => [fmtIDR(Number(val)), 'Volume']} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {data.map((_, idx) => (
                    <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />
                  ))}
                </Bar>
              </BarChart>
            ) : chartType === 'line' ? (
              <LineChart data={data}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} width={64} tickFormatter={(v) => `${Math.round(v / 1_000_000)}jt`} />
                <Tooltip formatter={(val: unknown) => [fmtIDR(Number(val)), 'Volume']} />
                <Line type="monotone" dataKey="value" stroke="#2563eb" strokeWidth={2.5} dot={{ r: 4 }} />
              </LineChart>
            ) : chartType === 'area' ? (
              <AreaChart data={data}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} width={64} tickFormatter={(v) => `${Math.round(v / 1_000_000)}jt`} />
                <Tooltip formatter={(val: unknown) => [fmtIDR(Number(val)), 'Volume']} />
                <Area type="monotone" dataKey="value" stroke="#059669" fill="#d1fae5" strokeWidth={2} />
              </AreaChart>
            ) : (
              <PieChart>
                <Pie data={data.filter((d) => d.value > 0)} dataKey="value" nameKey="label" innerRadius={52} outerRadius={82} paddingAngle={3}>
                  {data
                    .filter((d) => d.value > 0)
                    .map((_, idx) => (
                      <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />
                    ))}
                </Pie>
                <Tooltip formatter={(val: unknown) => [fmtIDR(Number(val)), 'Volume']} />
              </PieChart>
            )}
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

export function AdminCalendarWidget({ orders }: { orders: OrderRecord[] }) {
  const [calDate, setCalDate] = useState(() => new Date());
  const year = calDate.getFullYear();
  const month = calDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthNames = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  const orderDays = useMemo(() => {
    const map = new Map<number, number>();
    for (const o of orders) {
      const ms = toMillis(o.createdAt);
      if (!ms) continue;
      const d = new Date(ms);
      if (d.getFullYear() === year && d.getMonth() === month) {
        map.set(d.getDate(), (map.get(d.getDate()) || 0) + 1);
      }
    }
    return map;
  }, [orders, year, month]);

  const today = new Date();
  const isThisMonth = today.getFullYear() === year && today.getMonth() === month;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={() => setCalDate(new Date(year, month - 1, 1))}
          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
          aria-label="Bulan sebelumnya"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="text-sm font-semibold text-slate-900">
          {monthNames[month]} {year}
        </div>
        <button
          type="button"
          onClick={() => setCalDate(new Date(year, month + 1, 1))}
          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
          aria-label="Bulan berikutnya"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center mb-1">
        {dayNames.map((d) => (
          <div key={d} className="text-[11px] font-medium text-slate-400 py-1">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs font-mono tabular-nums">
        {Array.from({ length: firstDay }).map((_, idx) => (
          <div key={`empty-${idx}`} />
        ))}
        {Array.from({ length: daysInMonth }).map((_, idx) => {
          const day = idx + 1;
          const count = orderDays.get(day) || 0;
          const isToday = isThisMonth && today.getDate() === day;
          return (
            <div
              key={day}
              title={count > 0 ? `${count} pesanan` : undefined}
              className={`h-8 rounded-lg flex items-center justify-center relative ${
                isToday
                  ? 'bg-slate-900 text-white font-bold'
                  : count > 0
                    ? 'bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200'
                    : 'text-slate-600'
              }`}
            >
              {day}
            </div>
          );
        })}
      </div>

      <div className="mt-auto pt-4 flex items-center gap-4 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded bg-slate-900" />
          Hari ini
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded bg-emerald-100 border border-emerald-300" />
          Ada pesanan
        </span>
      </div>
    </div>
  );
}
