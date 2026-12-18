import {
  STATUS_META,
  TX_STATUS_META,
  TX_TYPE_META,
  type OrderStatus,
  type PaymentStatus,
  type TxStatus,
  type TxType,
} from '../types';

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const meta = STATUS_META[status] || STATUS_META.pending;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap ${meta.badgeClass}`}>
      {meta.label}
    </span>
  );
}

export function TxStatusBadge({ status }: { status: TxStatus }) {
  const meta = TX_STATUS_META[status] || TX_STATUS_META.pending;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap ${meta.badgeClass}`}>
      {meta.label}
    </span>
  );
}

export function TxTypeBadge({ type }: { type: TxType }) {
  const meta = TX_TYPE_META[type] || TX_TYPE_META.adjustment;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap ${meta.badgeClass}`}>
      {meta.label}
    </span>
  );
}

export function PaymentStatusLabel({ status }: { status: PaymentStatus }) {
  if (status === 'paid_balance') {
    return <span className="text-xs font-medium text-emerald-700">Lunas via Saldo</span>;
  }
  if (status === 'refunded') {
    return <span className="text-xs font-medium text-amber-700">Dana Dikembalikan</span>;
  }
  return <span className="text-xs font-medium text-slate-500">Belum Potong Saldo</span>;
}
