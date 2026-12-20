import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'admin' | 'sales' | 'pembeli' | 'pengirim' | 'investor';
export type OrderStatus = 'pending' | 'processing' | 'sent' | 'completed' | 'cancelled';
export type CurrencyCode = 'SAR' | 'IDR';
export type TransferStatus = 'mix' | 'lunas' | 'dp' | 'belum' | 'cicilan';
export type PaymentStatus = 'unpaid' | 'paid_balance' | 'verified' | 'refunded';
export type TxType = 'deposit' | 'order_payment' | 'adjustment' | 'refund';
export type TxDirection = 'credit' | 'debit';
export type TxMethod = 'transfer' | 'ewallet' | 'cash' | 'saldo' | 'system';
export type TxStatus = 'pending' | 'approved' | 'rejected';
export type AuditCategory = 'auth' | 'order' | 'payment' | 'customer' | 'bank' | 'user' | 'settings';
export type TermDepositStatus = 'none' | 'active' | 'partial' | 'settled';
export type ChatChannel = 'delivery' | 'general';

export const BOOTSTRAP_ADMIN_EMAIL = 'cirumpak@gmail.com';

export const LIMITS = {
  NAME_MAX: 100,
  PHONE_MIN: 8,
  PHONE_MAX: 18,
  BANK_NAME_MAX: 60,
  BANK_ACCOUNT_MAX: 40,
  BANK_HOLDER_MAX: 120,
  NOTE_MAX: 400,
  KETERANGAN_MAX: 500,
  TUJUAN_MAX: 160,
  RESERVASI_MAX: 120,
  ONGKIR_MAX: 80,
  PROOF_DATA_URL_MAX: 290_000,
  MAX_DEPOSIT_IDR: 500_000_000,
  MAX_AMOUNT_IDR: 50_000_000_000,
  MIN_KURS: 100,
  MAX_KURS: 100_000,
  MAX_CASH_SAR: 500_000_000,
  MAX_CASH_IDR: 500_000_000_000,
  MAX_COMMISSION: 25,
  CHAT_MESSAGE_MAX: 800,
  LOCATION_NOTE_MAX: 200,
} as const;

export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['processing', 'cancelled'],
  processing: ['sent', 'cancelled'],
  sent: ['completed'],
  completed: [],
  cancelled: [],
};

export const STATUS_META: Record<OrderStatus, { label: string; badgeClass: string; dotColor: string }> = {
  pending: { label: 'Menunggu', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200', dotColor: '#d97706' },
  processing: { label: 'Diproses', badgeClass: 'bg-blue-50 text-blue-800 border-blue-200', dotColor: '#2563eb' },
  sent: { label: 'Terkirim', badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200', dotColor: '#4f46e5' },
  completed: { label: 'Selesai', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200', dotColor: '#059669' },
  cancelled: { label: 'Dibatalkan', badgeClass: 'bg-rose-50 text-rose-800 border-rose-200', dotColor: '#dc2626' },
};

export const TX_STATUS_META: Record<TxStatus, { label: string; badgeClass: string }> = {
  pending: { label: 'Menunggu', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  approved: { label: 'Disetujui', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  rejected: { label: 'Ditolak', badgeClass: 'bg-rose-50 text-rose-800 border-rose-200' },
};

export const TX_TYPE_META: Record<TxType, { label: string; badgeClass: string }> = {
  deposit: { label: 'Deposit', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  order_payment: { label: 'Bayar Order', badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  adjustment: { label: 'Penyesuaian', badgeClass: 'bg-blue-50 text-blue-800 border-blue-200' },
  refund: { label: 'Refund', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
};

export const ROLE_LABEL: Record<UserRole, string> = {
  admin: 'Admin',
  sales: 'PIC / Agen',
  pembeli: 'Pembeli',
  pengirim: 'Pengirim',
  investor: 'Investor',
};

export const TERM_DEPOSIT_STATUS_META: Record<TermDepositStatus, { label: string; badgeClass: string }> = {
  none: { label: 'Nonaktif', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' },
  active: { label: 'Aktif / Kesepakatan', badgeClass: 'bg-blue-50 text-blue-800 border-blue-200' },
  partial: { label: 'Cicilan / Sebagian', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  settled: { label: 'Lunas', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
};

export const TRANSFER_STATUS_LIST: TransferStatus[] = ['mix', 'lunas', 'dp', 'belum', 'cicilan'];

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  customerId?: string | null;
  investorCapitalIdr?: number | null;
  investorSharePercent?: number | null;
  active: boolean;
  photoURL?: string | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StaffDirectoryEntry {
  uid: string;
  name: string;
  role: 'admin' | 'sales' | 'pengirim';
  phone: string;
  active: boolean;
  updatedAt?: Timestamp | null;
}

export interface StaffInviteRecord {
  email: string;
  name: string;
  phone: string;
  role: 'admin' | 'sales' | 'pengirim' | 'pembeli' | 'investor';
  customerId?: string | null;
  investorCapitalIdr?: number | null;
  investorSharePercent?: number | null;
  active: boolean;
  invitedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  linkedUid?: string | null;
  assignedSalesId?: string | null;
  assignedSalesName?: string | null;
  balanceIdr: number;
  totalOrders: number;
  totalVolumeIdr: number;
  firstOrderId?: string | null;
  autoRegistered: boolean;
  notes?: string | null;
  active: boolean;
  createdBy: string;
  lastOrderAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface BankAccount {
  id: string;
  bankName: string;
  bankAccount: string;
  bankHolder: string;
  active: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface BankSnapshot {
  id: string;
  bankName: string;
  bankAccount: string;
  bankHolder: string;
}

export interface BankSplitEntry {
  bankId: string;
  bankName: string;
  bankAccount: string;
  bankHolder: string;
  amount: number;
  proofId?: string | null;
}

export interface GlobalSettings {
  commissionEnabled?: boolean;
  commissionRate: number;
  defaultKurs: number;
  costKurs?: number;
  businessName: string;
  supportPhone?: string;
  cashSarBalance?: number;
  cashIdrBalance?: number;
  cashSarUpdatedAt?: Timestamp | null;
  cashSarUpdatedBy?: string | null;
  updatedBy: string;
  updatedAt?: Timestamp | null;
}

export interface PublicContact {
  businessName: string;
  supportPhone: string;
  updatedAt?: Timestamp | null;
}

export interface OrderRecord {
  id: string;
  date: string;
  customerId: string;
  customerName: string;
  buyerUid?: string | null;
  buyerPhone: string;
  nominal: number;
  currency: CurrencyCode;
  kurs: number;
  costKurs?: number | null;
  equivalentIdr: number;
  equivalentSar: number;
  tujuan: string;
  recipientName?: string | null;
  recipientPhone?: string | null;
  destinationLat?: number | null;
  destinationLng?: number | null;
  destinationMapsUrl?: string | null;
  reservasi: string;
  ongkir: string;
  statusTransfer: TransferStatus;
  paymentStatus: PaymentStatus;
  paidFromBalanceIdr: number;
  salesId: string;
  salesName: string;
  salesPhone: string;
  senderId?: string | null;
  senderName?: string | null;
  senderPhone: string;
  keterangan: string;
  status: OrderStatus;
  hasSenderProof: boolean;
  senderProofId?: string | null;
  senderProofAt?: Timestamp | null;
  createdBy: string;
  createdByRole: 'admin' | 'sales' | 'pembeli';
  isTermDeposit?: boolean;
  termDepositAmountIdr?: number;
  termDepositDueDate?: string | null;
  termDepositNote?: string | null;
  termDepositStatus?: TermDepositStatus;
  assignedPaymentBanks?: BankSplitEntry[] | null;
  paymentInstructionNote?: string | null;
  verifiedPaidIdr?: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TransactionRecord {
  id: string;
  customerId: string;
  buyerUid?: string | null;
  userName: string;
  type: TxType;
  direction: TxDirection;
  amount: number;
  method: TxMethod;
  status: TxStatus;
  note: string;
  rejectReason?: string | null;
  orderId?: string | null;
  proofId?: string | null;
  bankId?: string | null;
  bankSnapshot?: BankSnapshot | null;
  bankSplits?: BankSplitEntry[] | null;
  idempotencyKey: string;
  createdBy: string;
  reviewedBy?: string | null;
  reviewedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ProofRecord {
  id: string;
  kind: 'deposit_proof' | 'delivery_proof';
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  uploadedBy: string;
  buyerUid?: string | null;
  salesId?: string | null;
  senderId?: string | null;
  orderId?: string | null;
  createdAt?: Timestamp | null;
}

export interface AuditLogRecord {
  id: string;
  action: string;
  category: AuditCategory;
  details: string;
  entityId?: string | null;
  byUid: string;
  byName: string;
  byRole: UserRole;
  createdAt?: Timestamp | null;
}

export interface OrderMessageRecord {
  id: string;
  orderId: string;
  channel: ChatChannel;
  text: string;
  senderUid: string;
  senderName: string;
  senderRole: UserRole;
  lat?: number | null;
  lng?: number | null;
  createdAt?: Timestamp | null;
}

export interface CourierLocationRecord {
  orderId: string;
  senderId: string;
  senderName: string;
  buyerUid?: string | null;
  salesId: string;
  lat: number;
  lng: number;
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
  note: string;
  destinationText: string;
  isSharing: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}
