import { CheckCircle2 } from 'lucide-react';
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

export function PaymentStatusLabel({
  status,
  verifiedPaidIdr = 0,
  hasAssignedBanks = false,
  showWalletTerm = false,
}: {
  status: PaymentStatus;
  verifiedPaidIdr?: number;
  hasAssignedBanks?: boolean;
  showWalletTerm?: boolean;
}) {
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md border bg-emerald-50 text-emerald-800 border-emerald-200 whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
        Pembayaran Terverifikasi
      </span>
    );
  }
  if (status === 'paid_balance') {
    return (
      <span className="text-xs font-semibold text-emerald-700">
        {showWalletTerm ? 'Lunas via Saldo' : 'Pembayaran Terverifikasi'}
      </span>
    );
  }
  if (status === 'refunded') {
    return <span className="text-xs font-medium text-amber-700">Dana Dikembalikan</span>;
  }
  if (verifiedPaidIdr > 0) {
    return <span className="text-xs font-semibold text-amber-700">Terverifikasi Sebagian</span>;
  }
  if (hasAssignedBanks) {
    return <span className="text-xs font-medium text-blue-700">Menunggu Transfer Multi-Rek</span>;
  }
  return <span className="text-xs font-medium text-slate-500">Menunggu Pembayaran</span>;
}
