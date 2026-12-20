import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  Ban,
  BarChart3,
  Building2,
  ClipboardList,
  Copy,
  Eye,
  EyeOff,
  FileDown,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  LIMITS,
  ROLE_LABEL,
  STATUS_META,
  type AuditLogRecord,
  type BankAccount,
  type CourierLocationRecord,
  type CustomerRecord,
  type GlobalSettings,
  type OrderRecord,
  type OrderStatus,
  type StaffDirectoryEntry,
  type StaffInviteRecord,
  type TransactionRecord,
  type TxDirection,
  type TxMethod,
  type UserProfile,
  type UserRole,
} from '../types';
import { buildLoginInviteMessage, fmtDT, fmtIDR, fmtSAR, supportWaLink, waLink } from '../lib/format';
import {
  addOrInviteStaffMember,
  assignOrderSender,
  createAccountByAdminWithPassword,
  createAndLinkCustomerToUser,
  createManualCustomer,
  deleteBankAccount,
  deleteStaffInvite,
  deleteUserAccount,
  linkUserToCustomer,
  rejectUserRegistration,
  reviewDepositRequest,
  saveBankAccount,
  saveGlobalSettings,
  seedInitialConfig,
  submitAdminMultiBankDeposit,
  submitBalanceAdjustment,
  transitionOrderStatus,
  updateCashSarAndRate,
  updateOrderTermDeposit,
  updateUserRoleAndProfile,
  type TermDepositInput,
} from '../lib/services';
import { extractFriendlyError } from '../firebase';
import { useToast } from './ToastProvider';
import { AdminCalendarWidget, AdminVolumeChart } from './AdminCharts';
import { OrderForm } from './OrderForm';
import { OrderCard } from './OrderCard';
import { TxTable } from './TxTable';
import { Modal, ProofViewerModal } from './Modal';
import { OrderStatusBadge } from './StatusBadge';
import { CashSarBanner } from './CashSarBanner';
import {
  exportAuditLogsReportPdf,
  exportCustomersReportPdf,
  exportOrdersReportPdf,
  exportSalesCommissionReportPdf,
  exportTransactionsReportPdf,
  type SalesSummaryRow,
} from '../lib/pdf';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { GuidePdfButton } from './GuidePdfButton';
import { OrderChatModal } from './OrderChatModal';
import { AdminLiveFleetPanel, LiveLocationModal } from './LiveLocationModal';
import { AssignPaymentBanksModal } from './AssignPaymentBanksModal';

type AdminTab =
  | 'dashboard'
  | 'orders'
  | 'live'
  | 'customers'
  | 'transactions'
  | 'sales'
  | 'users'
  | 'audit'
  | 'settings';

interface AdminDashboardProps {
  user: UserProfile;
  orders: OrderRecord[];
  customers: CustomerRecord[];
  transactions: TransactionRecord[];
  banks: BankAccount[];
  usersList: UserProfile[];
  staffList: StaffDirectoryEntry[];
  staffInvites: StaffInviteRecord[];
  auditLogs: AuditLogRecord[];
  courierLocations: CourierLocationRecord[];
  settings: GlobalSettings | null;
  onSignOut: () => void;
}

export function AdminDashboard({
  user,
  orders,
  customers,
  transactions,
  banks,
  usersList,
  staffList,
  staffInvites,
  auditLogs,
  courierLocations,
  settings,
  onSignOut,
}: AdminDashboardProps) {
  const { notify } = useToast();
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Filters
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [customerSearch, setCustomerSearch] = useState('');
  const [userRoleTab, setUserRoleTab] = useState<'all' | UserRole>('all');
  const [userSearch, setUserSearch] = useState('');
  const [auditSearch, setAuditSearch] = useState('');

  // Modals & action states
  const [viewProofOrder, setViewProofOrder] = useState<OrderRecord | null>(null);
  const [viewProofTx, setViewProofTx] = useState<TransactionRecord | null>(null);
  const [chatOrder, setChatOrder] = useState<OrderRecord | null>(null);
  const [mapOrder, setMapOrder] = useState<OrderRecord | null>(null);
  const [assignBanksOrder, setAssignBanksOrder] = useState<OrderRecord | null>(null);
  const [busyTxId, setBusyTxId] = useState<string | null>(null);
  const [rejectTx, setRejectTx] = useState<TransactionRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Balance adjustment
  const [showAdj, setShowAdj] = useState(false);
  const [adjCustId, setAdjCustId] = useState('');
  const [adjDir, setAdjDir] = useState<TxDirection>('credit');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjNote, setAdjNote] = useState('');
  const [savingAdj, setSavingAdj] = useState(false);

  // Multi-bank admin deposit / direct order payment panel
  const [showMultiDep, setShowMultiDep] = useState(false);
  const [mdCustId, setMdCustId] = useState('');
  const [mdMode, setMdMode] = useState<'deposit' | 'order_payment'>('deposit');
  const [mdOrderId, setMdOrderId] = useState('');
  const [mdMethod, setMdMethod] = useState<TxMethod>('transfer');
  const [mdNote, setMdNote] = useState('');
  const [mdSelectedBanks, setMdSelectedBanks] = useState<string[]>([]);
  const [mdAmounts, setMdAmounts] = useState<Record<string, string>>({});
  const [savingMd, setSavingMd] = useState(false);

  // Manual customer modal
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custNotes, setCustNotes] = useState('');
  const [custSalesId, setCustSalesId] = useState('');
  const [savingCust, setSavingCust] = useState(false);

  // User edit & link modal
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('pembeli');
  const [editActive, setEditActive] = useState(true);
  const [editInvCapital, setEditInvCapital] = useState('');
  const [editInvShare, setEditInvShare] = useState('');
  const [savingUser, setSavingUser] = useState(false);

  const [linkingUser, setLinkingUser] = useState<UserProfile | null>(null);
  const [linkMode, setLinkMode] = useState<'existing' | 'create'>('create');
  const [selectedLinkCustId, setSelectedLinkCustId] = useState('');
  const [linkNewName, setLinkNewName] = useState('');
  const [linkNewPhone, setLinkNewPhone] = useState('');
  const [linkingBusy, setLinkingBusy] = useState(false);

  // Bank form
  const [editingBank, setEditingBank] = useState<{
    id?: string;
    bankName: string;
    bankAccount: string;
    bankHolder: string;
    active: boolean;
  } | null>(null);
  const [savingBank, setSavingBank] = useState(false);

  // Add / Invite Admin, PIC/Agen, Sender, Buyer, or Investor modal
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [staffRoleInput, setStaffRoleInput] = useState<'admin' | 'sales' | 'pengirim' | 'pembeli' | 'investor'>('sales');
  const [staffNameInput, setStaffNameInput] = useState('');
  const [staffEmailInput, setStaffEmailInput] = useState('');
  const [staffPhoneInput, setStaffPhoneInput] = useState('');
  const [staffPasswordInput, setStaffPasswordInput] = useState('');
  const [staffShowPassword, setStaffShowPassword] = useState(false);
  const [staffInvCapital, setStaffInvCapital] = useState('');
  const [staffInvShare, setStaffInvShare] = useState('');
  const [savingStaff, setSavingStaff] = useState(false);
  const [createdCreds, setCreatedCreds] = useState<{
    name: string;
    email: string;
    password: string;
    roleLabel: string;
    phone: string;
  } | null>(null);

  // Global settings form
  const [bizName, setBizName] = useState(settings?.businessName || 'Hamra Exchange');
  const [defaultKurs, setDefaultKurs] = useState(String(settings?.defaultKurs ?? 4865));
  const [costKurs, setCostKurs] = useState(settings?.costKurs ? String(settings.costKurs) : '');
  const [commEnabled, setCommEnabled] = useState(Boolean(settings?.commissionEnabled));
  const [commRate, setCommRate] = useState(String(settings?.commissionRate ?? 1));
  const [supportPhoneInput, setSupportPhoneInput] = useState(settings?.supportPhone || '');
  const [savingSettings, setSavingSettings] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // User rejection / deletion confirmation modals (avoid flaky window.confirm in iOS/iframe)
  const [rejectingUser, setRejectingUser] = useState<UserProfile | null>(null);
  const [rejectUserReason, setRejectUserReason] = useState('');
  const [rejectingUserBusy, setRejectingUserBusy] = useState(false);
  const [deletingUser, setDeletingUser] = useState<UserProfile | null>(null);
  const [deletingUserBusy, setDeletingUserBusy] = useState(false);
  const [deletingInvite, setDeletingInvite] = useState<StaffInviteRecord | null>(null);
  const [deletingInviteBusy, setDeletingInviteBusy] = useState(false);

  // Bidirectional SAR <-> IDR balance & dual-rate (Modal & Jual) modal
  const [showCashSarModal, setShowCashSarModal] = useState(false);
  const [sarMode, setSarMode] = useState<'add' | 'subtract' | 'set'>('add');
  const [sarAmount, setSarAmount] = useState('');
  const [idrAmount, setIdrAmount] = useState('');
  const [lastEditedCurrency, setLastEditedCurrency] = useState<'SAR' | 'IDR'>('SAR');
  const [sarNextKurs, setSarNextKurs] = useState(String(settings?.defaultKurs ?? 4865));
  const [sarNextCostKurs, setSarNextCostKurs] = useState(settings?.costKurs ? String(settings.costKurs) : '');
  const [sarNote, setSarNote] = useState('');
  const [savingCashSar, setSavingCashSar] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setBizName(settings.businessName);
    setDefaultKurs(String(settings.defaultKurs));
    setCostKurs(settings.costKurs ? String(settings.costKurs) : '');
    setCommEnabled(Boolean(settings.commissionEnabled));
    setCommRate(String(settings.commissionRate));
    setSupportPhoneInput(settings.supportPhone || '');
  }, [settings]);

  const pendingOrdersCount = orders.filter((o) => o.status === 'pending').length;
  const pendingDeposits = transactions.filter(
    (t) => (t.type === 'deposit' || t.type === 'order_payment') && t.status === 'pending'
  );

  const pendingStaffInvites = useMemo(() => {
    const activeEmails = new Set(
      usersList
        .filter((u) => u.active)
        .map((u) => u.email.trim().toLowerCase())
    );
    return staffInvites.filter((inv) => inv.active && !activeEmails.has(inv.email.toLowerCase()));
  }, [staffInvites, usersList]);

  const pendingBuyerRegistrations = useMemo(() => {
    return usersList.filter((u) => u.role === 'pembeli' && u.active && !u.customerId);
  }, [usersList]);

  const teamMembers = useMemo(() => {
    return usersList.filter((u) => u.role === 'sales' || u.role === 'pengirim');
  }, [usersList]);

  const kpis = useMemo(() => {
    const valid = orders.filter((o) => o.status !== 'cancelled');
    const volumeIdr = valid.reduce((s, o) => s + Number(o.equivalentIdr || 0), 0);
    const totalBalance = customers.reduce((s, c) => s + Number(c.balanceIdr || 0), 0);
    return {
      volumeIdr,
      totalBalance,
      completed: orders.filter((o) => o.status === 'completed').length,
      sent: orders.filter((o) => o.status === 'sent').length,
      processing: orders.filter((o) => o.status === 'processing').length,
      pending: pendingOrdersCount,
      cancelled: orders.filter((o) => o.status === 'cancelled').length,
      salesCount: staffList.filter((s) => s.active && s.role === 'sales').length,
      senderCount: staffList.filter((s) => s.active && s.role === 'pengirim').length,
    };
  }, [orders, customers, pendingOrdersCount, staffList]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.buyerPhone.includes(q) ||
        o.salesName.toLowerCase().includes(q)
      );
    });
  }, [orders, orderSearch, orderStatusFilter]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return customers.filter((c) => {
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.phone.includes(q);
    });
  }, [customers, customerSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return usersList.filter((u) => {
      if (userRoleTab !== 'all' && u.role !== userRoleTab) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.phone.includes(q)
      );
    });
  }, [usersList, userRoleTab, userSearch]);

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.byName.toLowerCase().includes(q)
    );
  }, [auditLogs, auditSearch]);

  const salesSummaryRows = useMemo<Array<SalesSummaryRow & { uid: string }>>(() => {
    const rate = settings?.commissionRate ?? 1;
    return staffList
      .filter((s) => s.role === 'sales' || s.role === 'admin')
      .map((s) => {
        const so = orders.filter((o) => o.salesId === s.uid);
        const volumeIdr = so
          .filter((o) => o.status === 'completed')
          .reduce((sum, o) => sum + Number(o.equivalentIdr || 0), 0);
        const commissionIdr = Math.round((volumeIdr * rate) / 100);
        return {
          uid: s.uid,
          name: s.name,
          roleLabel: ROLE_LABEL[s.role],
          total: so.length,
          pending: so.filter((o) => o.status === 'pending').length,
          processing: so.filter((o) => o.status === 'processing').length,
          sent: so.filter((o) => o.status === 'sent').length,
          completed: so.filter((o) => o.status === 'completed').length,
          volumeIdr,
          commissionIdr,
        };
      });
  }, [staffList, orders, settings?.commissionRate]);

  const businessLabel = settings?.businessName || 'Hamra Exchange';
  const isCommissionEnabled = Boolean(settings?.commissionEnabled);
  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const runPdf = async (action: () => Promise<void>, successMessage: string) => {
    try {
      await action();
      notify(successMessage, 'success');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    }
  };

  const handleStatusChange = async (order: OrderRecord, next: OrderStatus) => {
    try {
      const res = await transitionOrderStatus(user, order.id, next);
      if (res.refundedIdr > 0) {
        notify(`Order dibatalkan & dana terverifikasi ${fmtIDR(res.refundedIdr)} dikembalikan otomatis ke saldo pembeli.`, 'success');
      } else {
        notify(`Status order ${order.id} diubah.`, 'success');
      }
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    }
  };

  const handleAssignSender = async (order: OrderRecord, sender: StaffDirectoryEntry) => {
    try {
      await assignOrderSender(user, order, sender);
      notify(`Order ${order.id} ditugaskan ke ${sender.name}.`, 'success');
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

  const handleApproveDeposit = async (tx: TransactionRecord) => {
    setBusyTxId(tx.id);
    try {
      const res = await reviewDepositRequest(user, tx.id, 'approved');
      if (res.type === 'order_payment' && res.orderId) {
        const extraMsg =
          res.excessIdr > 0
            ? ` Kelebihan ${fmtIDR(res.excessIdr)} otomatis dikreditkan ke saldo pembeli.`
            : '';
        notify(
          res.isFullyPaid
            ? `Pembayaran order ${res.orderId} lunas (${fmtIDR(res.verifiedPaidIdr)}) — status: Pembayaran Terverifikasi!${extraMsg}`
            : `Pembayaran order ${res.orderId} sebesar ${fmtIDR(tx.amount)} disetujui (terverifikasi: ${fmtIDR(res.verifiedPaidIdr)}).${extraMsg}`,
          'success'
        );
      } else {
        notify(`Deposit ${fmtIDR(tx.amount)} untuk ${tx.userName} disetujui.`, 'success');
      }
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setBusyTxId(null);
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectTx) return;
    setBusyTxId(rejectTx.id);
    try {
      await reviewDepositRequest(user, rejectTx.id, 'rejected', rejectReason);
      notify(
        rejectTx.type === 'order_payment' ? 'Bukti pembayaran pesanan ditolak.' : 'Deposit ditolak.',
        'info'
      );
      setRejectTx(null);
      setRejectReason('');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setBusyTxId(null);
    }
  };

  const handleAdjustSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (savingAdj) return;
    setSavingAdj(true);
    try {
      await submitBalanceAdjustment(user, adjCustId, adjDir, Number(adjAmount), adjNote);
      notify('Penyesuaian saldo berhasil disimpan.', 'success');
      setAdjCustId('');
      setAdjAmount('');
      setAdjNote('');
      setShowAdj(false);
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSavingAdj(false);
    }
  };

  const activeBanksList = useMemo(() => banks.filter((b) => b.active), [banks]);
  const mdSelectedBankObjs = useMemo(
    () => activeBanksList.filter((b) => mdSelectedBanks.includes(b.id)),
    [activeBanksList, mdSelectedBanks]
  );
  const mdTotalAmount = useMemo(
    () =>
      mdSelectedBankObjs.reduce((sum, b) => {
        const val = Math.round(Number(mdAmounts[b.id] || 0));
        return sum + (Number.isFinite(val) && val > 0 ? val : 0);
      }, 0),
    [mdSelectedBankObjs, mdAmounts]
  );
  const mdCustomerOrders = useMemo(
    () =>
      mdCustId
        ? orders.filter(
            (o) =>
              o.customerId === mdCustId &&
              o.status !== 'cancelled' &&
              o.paymentStatus !== 'verified' &&
              o.paymentStatus !== 'paid_balance' &&
              o.paymentStatus !== 'refunded'
          )
        : [],
    [orders, mdCustId]
  );

  const toggleMdBank = (bankId: string) => {
    setMdSelectedBanks((prev) => {
      if (prev.includes(bankId)) return prev.filter((id) => id !== bankId);
      if (prev.length >= 5) {
        notify('Maksimal 5 rekening tujuan dalam satu transaksi.', 'info');
        return prev;
      }
      return [...prev, bankId];
    });
  };

  const handleMultiDepSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (savingMd || !mdCustId || mdSelectedBankObjs.length === 0) return;
    setSavingMd(true);
    try {
      const splits = mdSelectedBankObjs.map((bank) => ({
        bank,
        amount: Math.round(Number(mdAmounts[bank.id] || 0)),
      }));
      await submitAdminMultiBankDeposit(user, {
        customerId: mdCustId,
        mode: mdMode,
        orderId: mdMode === 'order_payment' ? mdOrderId || null : null,
        method: mdMethod,
        note: mdNote,
        splits,
      });
      notify(
        mdMode === 'deposit'
          ? `Deposit ${fmtIDR(mdTotalAmount)} (${splits.length} rekening) berhasil ditambahkan ke saldo pembeli.`
          : `Pembayaran order ${fmtIDR(mdTotalAmount)} (${splits.length} rekening) berhasil dicatat.`,
        'success'
      );
      setMdCustId('');
      setMdOrderId('');
      setMdNote('');
      setMdSelectedBanks([]);
      setMdAmounts({});
      setShowMultiDep(false);
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSavingMd(false);
    }
  };

  const handleAddCustomer = async (e: FormEvent) => {
    e.preventDefault();
    setSavingCust(true);
    try {
      const res = await createManualCustomer(
        user,
        {
          name: custName,
          phone: custPhone,
          email: custEmail.trim() || undefined,
          notes: custNotes,
          assignedSalesId: custSalesId,
        },
        staffList
      );
      notify(
        res.inviteCreated
          ? `Pembeli ${custName} ditambahkan & email login diaktifkan.`
          : `Pembeli ${custName} berhasil ditambahkan.`,
        'success'
      );
      setShowAddCustomer(false);
      setCustName('');
      setCustPhone('');
      setCustEmail('');
      setCustNotes('');
      setCustSalesId('');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSavingCust(false);
    }
  };

  const openEditUser = (u: UserProfile) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditPhone(u.phone || '');
    setEditRole(u.role);
    setEditActive(u.active);
    setEditInvCapital(u.investorCapitalIdr ? String(u.investorCapitalIdr) : '');
    setEditInvShare(
      typeof u.investorSharePercent === 'number' ? String(u.investorSharePercent) : ''
    );
  };

  const handleSaveUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSavingUser(true);
    try {
      await updateUserRoleAndProfile(user, editingUser, {
        name: editName,
        phone: editPhone,
        role: editRole,
        active: editActive,
        investorCapitalIdr: editRole === 'investor' ? Number(editInvCapital || 0) : null,
        investorSharePercent: editRole === 'investor' ? Number(editInvShare || 0) : null,
      });
      notify('Hak akses pengguna berhasil diperbarui.', 'success');
      setEditingUser(null);
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSavingUser(false);
    }
  };

  const generateInitialPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    let pwd = '';
    const arr = new Uint32Array(10);
    window.crypto.getRandomValues(arr);
    for (let i = 0; i < arr.length; i++) {
      pwd += chars[arr[i] % chars.length];
    }
    setStaffPasswordInput(pwd);
    setStaffShowPassword(true);
  };

  const openAddStaffModal = (
    defaultRole: 'admin' | 'sales' | 'pengirim' | 'pembeli' | 'investor' = 'sales'
  ) => {
    setStaffRoleInput(defaultRole);
    setStaffNameInput('');
    setStaffEmailInput('');
    setStaffPhoneInput('');
    setStaffPasswordInput('');
    setStaffShowPassword(false);
    setStaffInvCapital('');
    setStaffInvShare('');
    setCreatedCreds(null);
    setShowAddStaff(true);
  };

  const handleSaveStaff = async (e: FormEvent) => {
    e.preventDefault();
    if (savingStaff) return;
    setSavingStaff(true);
    try {
      const trimmedPwd = staffPasswordInput.trim();
      const matchedExisting = usersList.some(
        (u) => u.email.trim().toLowerCase() === staffEmailInput.trim().toLowerCase()
      );
      if (trimmedPwd && !matchedExisting) {
        const res = await createAccountByAdminWithPassword(
          user,
          {
            name: staffNameInput,
            email: staffEmailInput,
            password: trimmedPwd,
            phone: staffPhoneInput,
            role: staffRoleInput,
            investorCapitalIdr: staffRoleInput === 'investor' ? Number(staffInvCapital || 0) : null,
            investorSharePercent: staffRoleInput === 'investor' ? Number(staffInvShare || 0) : null,
          },
          usersList
        );
        setCreatedCreds({
          name: res.name,
          email: res.email,
          password: res.password,
          roleLabel: ROLE_LABEL[res.role],
          phone: res.phone,
        });
        notify(
          `Akun ${ROLE_LABEL[res.role]} (${res.email}) berhasil dibuat dengan Email & Password!`,
          'success'
        );
        setStaffNameInput('');
        setStaffEmailInput('');
        setStaffPhoneInput('');
        setStaffPasswordInput('');
        setStaffInvCapital('');
        setStaffInvShare('');
        return;
      }

      const outcome = await addOrInviteStaffMember(
        user,
        {
          name: staffNameInput,
          email: staffEmailInput,
          phone: staffPhoneInput,
          role: staffRoleInput,
          investorCapitalIdr: staffRoleInput === 'investor' ? Number(staffInvCapital || 0) : null,
          investorSharePercent: staffRoleInput === 'investor' ? Number(staffInvShare || 0) : null,
        },
        usersList
      );
      if (outcome === 'promoted') {
        notify(`${staffNameInput.trim()} langsung diaktifkan sebagai ${ROLE_LABEL[staffRoleInput]}.`, 'success');
      } else if (outcome === 'invited_with_customer') {
        notify(
          `Pembeli ${staffNameInput.trim()} terdaftar & profil saldo/transaksi dibuat otomatis.`,
          'success'
        );
      } else {
        notify(
          `${staffNameInput.trim()} didaftarkan sebagai ${ROLE_LABEL[staffRoleInput]} (${staffEmailInput.trim().toLowerCase()}).`,
          'success'
        );
      }
      setShowAddStaff(false);
      setStaffNameInput('');
      setStaffEmailInput('');
      setStaffPhoneInput('');
      setStaffPasswordInput('');
      setStaffInvCapital('');
      setStaffInvShare('');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSavingStaff(false);
    }
  };

  const handleDeleteInvite = (invite: StaffInviteRecord) => {
    setDeletingInvite(invite);
  };

  const confirmDeleteInvite = async () => {
    if (!deletingInvite || deletingInviteBusy) return;
    setDeletingInviteBusy(true);
    try {
      await deleteStaffInvite(user, deletingInvite);
      notify(`Undangan pendaftaran ${deletingInvite.name} dibatalkan / dihapus.`, 'info');
      setDeletingInvite(null);
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setDeletingInviteBusy(false);
    }
  };

  const confirmRejectUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!rejectingUser || rejectingUserBusy) return;
    setRejectingUserBusy(true);
    try {
      await rejectUserRegistration(user, rejectingUser, rejectUserReason);
      notify(`Akun ${rejectingUser.name} berhasil ditangguhkan / dinonaktifkan sementara.`, 'info');
      setRejectingUser(null);
      setRejectUserReason('');
      setEditingUser(null);
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setRejectingUserBusy(false);
    }
  };

  const confirmDeleteUser = async () => {
    if (!deletingUser || deletingUserBusy) return;
    setDeletingUserBusy(true);
    try {
      await deleteUserAccount(user, deletingUser);
      notify(`Pengguna ${deletingUser.name} (${deletingUser.email}) berhasil dihapus.`, 'success');
      setDeletingUser(null);
      setEditingUser(null);
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setDeletingUserBusy(false);
    }
  };

  const openLinkModal = (u: UserProfile) => {
    const emailLower = u.email.trim().toLowerCase();
    const matched =
      (u.customerId && customers.find((c) => c.id === u.customerId)) ||
      (u.phone && customers.find((c) => c.id === u.phone || c.phone === u.phone)) ||
      customers.find((c) => c.email && c.email.trim().toLowerCase() === emailLower) ||
      null;
    setLinkingUser(u);
    setSelectedLinkCustId(matched ? matched.id : '');
    setLinkNewName(u.name || '');
    setLinkNewPhone(u.phone || '');
    setLinkMode(matched ? 'existing' : 'create');
  };

  const handleLinkCustomer = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!linkingUser || linkingBusy) return;
    setLinkingBusy(true);
    try {
      if (linkMode === 'create') {
        const res = await createAndLinkCustomerToUser(user, linkingUser, {
          name: linkNewName,
          phone: linkNewPhone,
        });
        notify(
          res.created
            ? `Profil pembeli baru (${res.customerId}) dibuat & langsung ditautkan ke ${linkingUser.email}.`
            : `Akun ditautkan ke profil ${res.customerId} (${res.syncedOrders} order & ${res.syncedTx} transaksi disinkronkan).`,
          'success'
        );
      } else {
        const customer = customers.find((c) => c.id === selectedLinkCustId);
        if (!customer) {
          notify('Pilih profil pembeli yang valid dari daftar, atau beralih ke tab Buat Profil Baru.', 'error');
          return;
        }
        const res = await linkUserToCustomer(user, linkingUser, customer);
        notify(
          `Akun ditautkan ke ${customer.name} (${res.syncedOrders} order & ${res.syncedTx} transaksi disinkronkan).`,
          'success'
        );
      }
      setLinkingUser(null);
      setSelectedLinkCustId('');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setLinkingBusy(false);
    }
  };

  const handleSaveBank = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingBank) return;
    setSavingBank(true);
    try {
      await saveBankAccount(user, editingBank);
      notify(editingBank.id ? 'Rekening diperbarui.' : 'Rekening baru ditambahkan.', 'success');
      setEditingBank(null);
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSavingBank(false);
    }
  };

  const handleDeleteBank = async (b: BankAccount) => {
    if (!window.confirm(`Hapus rekening ${b.bankName} - ${b.bankAccount}? Data transaksi lama tetap menyimpan snapshot rekening.`)) return;
    try {
      await deleteBankAccount(user, b);
      notify('Rekening dihapus.', 'info');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await saveGlobalSettings(user, {
        businessName: bizName,
        defaultKurs: Number(defaultKurs),
        costKurs: costKurs.trim() ? Number(costKurs) : null,
        commissionEnabled: commEnabled,
        commissionRate: Number(commRate),
        supportPhone: supportPhoneInput,
      });
      notify('Pengaturan global berhasil disimpan.', 'success');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await seedInitialConfig(user);
      notify('Contoh rekening bank (BCA, BRI, BSI) & kurs default berhasil dibuat.', 'success');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSeeding(false);
    }
  };

  const openCashSarModal = () => {
    setSarMode('add');
    setSarAmount('');
    setIdrAmount('');
    setLastEditedCurrency('SAR');
    setSarNextKurs(String(settings?.defaultKurs ?? 4865));
    setSarNextCostKurs(settings?.costKurs ? String(settings.costKurs) : '');
    setSarNote('');
    setShowCashSarModal(true);
  };

  const storedKurs = Number(settings?.defaultKurs ?? 4865);
  const rawCashSar = Math.max(0, Number(settings?.cashSarBalance ?? 0));
  const rawCashIdr = Math.max(0, Number(settings?.cashIdrBalance ?? 0));
  const currentCashSar =
    rawCashSar > 0 ? rawCashSar : storedKurs > 0 && rawCashIdr > 0 ? rawCashIdr / storedKurs : 0;

  const previewKurs = Number(sarNextKurs) > 0 ? Number(sarNextKurs) : storedKurs;
  const previewCostKurs = Number(sarNextCostKurs) > 0 ? Number(sarNextCostKurs) : 0;
  const hasSarInput = sarAmount.trim() !== '';
  const parsedSarAmount = hasSarInput ? Math.max(0, Number(sarAmount) || 0) : 0;

  const handleSarInputChange = (val: string) => {
    setLastEditedCurrency('SAR');
    setSarAmount(val);
    const num = Number(val);
    if (val.trim() === '' || !Number.isFinite(num) || num < 0) {
      setIdrAmount('');
      return;
    }
    setIdrAmount(String(Math.round(num * previewKurs)));
  };

  const handleIdrInputChange = (val: string) => {
    setLastEditedCurrency('IDR');
    setIdrAmount(val);
    const num = Number(val);
    if (val.trim() === '' || !Number.isFinite(num) || num < 0 || previewKurs <= 0) {
      setSarAmount('');
      return;
    }
    setSarAmount(String(Number((num / previewKurs).toFixed(2))));
  };

  const handleSellKursChange = (val: string) => {
    setSarNextKurs(val);
    const nextK = Number(val);
    if (!Number.isFinite(nextK) || nextK <= 0) return;
    if (lastEditedCurrency === 'SAR' && sarAmount.trim() !== '') {
      const s = Number(sarAmount);
      if (Number.isFinite(s) && s >= 0) setIdrAmount(String(Math.round(s * nextK)));
    } else if (lastEditedCurrency === 'IDR' && idrAmount.trim() !== '') {
      const i = Number(idrAmount);
      if (Number.isFinite(i) && i >= 0) setSarAmount(String(Number((i / nextK).toFixed(2))));
    }
  };

  const previewNextSar = !hasSarInput
    ? currentCashSar
    : sarMode === 'add'
      ? Number((currentCashSar + parsedSarAmount).toFixed(2))
      : sarMode === 'subtract'
        ? Number((currentCashSar - parsedSarAmount).toFixed(2))
        : Number(parsedSarAmount.toFixed(2));
  const previewSaldoModalIdr = previewCostKurs > 0 ? Math.round(Math.max(0, previewNextSar) * previewCostKurs) : 0;
  const previewSaldoJualIdr = Math.round(Math.max(0, previewNextSar) * previewKurs);

  const handleSaveCashSar = async (e: FormEvent) => {
    e.preventDefault();
    if (savingCashSar) return;
    setSavingCashSar(true);
    try {
      const effectiveSarMode = hasSarInput ? sarMode : 'add';
      const effectiveSarAmount = hasSarInput ? Number(sarAmount) : 0;
      const kursVal = sarNextKurs.trim() === '' ? undefined : Number(sarNextKurs);
      const costKursVal = sarNextCostKurs.trim() === '' ? null : Number(sarNextCostKurs);
      const res = await updateCashSarAndRate(user, {
        mode: effectiveSarMode,
        amountSar: effectiveSarAmount,
        nextKurs: kursVal,
        nextCostKurs: costKursVal,
        note: sarNote.trim() || undefined,
      });
      notify(
        `Saldo diperbarui: Harga Jual ${fmtIDR(res.nextIdr)} (${fmtSAR(res.nextSar)})${res.costKurs ? ` · Modal ${fmtIDR(Math.round(res.nextSar * res.costKurs))}` : ''}.`,
        'success'
      );
      setShowCashSarModal(false);
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSavingCashSar(false);
    }
  };

  const liveCouriersCount = useMemo(
    () =>
      courierLocations.filter(
        (l) => l.isSharing && Date.now() - (l.updatedAt?.toMillis?.() ?? 0) <= 5 * 60 * 1000
      ).length,
    [courierLocations]
  );

  const navItems: { id: AdminTab; label: string; icon: typeof BarChart3; badge?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
    { id: 'orders', label: 'Pesanan', icon: Package, badge: pendingOrdersCount },
    { id: 'live', label: 'Live Kurir', icon: MapPin, badge: liveCouriersCount },
    { id: 'customers', label: 'Pembeli', icon: UserPlus },
    { id: 'transactions', label: 'Transaksi', icon: Wallet, badge: pendingDeposits.length },
    { id: 'sales', label: 'PIC / Agen & Pengirim', icon: TrendingUp },
    { id: 'users', label: 'Pengguna', icon: Users },
    { id: 'audit', label: 'Log Audit', icon: ShieldCheck },
    { id: 'settings', label: 'Pengaturan', icon: Settings },
  ];

  const selectTab = (id: AdminTab) => {
    setTab(id);
    setMobileNavOpen(false);
    if (id === 'settings' && settings) {
      setBizName(settings.businessName);
      setDefaultKurs(String(settings.defaultKurs));
      setCommEnabled(Boolean(settings.commissionEnabled));
      setCommRate(String(settings.commissionRate));
      setSupportPhoneInput(settings.supportPhone || '');
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-2">
        <BrandLogo variant="sidebar" className="min-w-0" />
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden text-slate-400 hover:text-white p-1"
          aria-label="Tutup menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="flex-1 text-left truncate">{item.label}</span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-500 text-slate-950 font-mono tabular-nums">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800 space-y-3">
        <div className="px-1">
          <div className="text-sm font-semibold text-white truncate">{user.name}</div>
          <div className="text-xs text-slate-400 truncate">Admin · {user.email}</div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-rose-300 border border-slate-700 hover:bg-slate-800 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Keluar
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 bg-slate-900 text-slate-200 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative w-64 max-w-[80vw] bg-slate-900 text-slate-200 h-full z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
              {navItems.find((n) => n.id === tab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <GuidePdfButton businessName={businessLabel} compact />
            <PWAInstallButton compact />
            {tab !== 'orders' && (
              <button
                type="button"
                onClick={() => selectTab('orders')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Buat Order
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* Quick Setup Prompt when no banks configured */}
          {banks.length === 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="text-amber-900">
                <strong>Pengaturan awal belum lengkap:</strong> belum ada rekening bank penerima deposit.
              </div>
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeed}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 disabled:opacity-60"
              >
                {seeding && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Buat Rekening &amp; Kurs Awal
              </button>
            </div>
          )}

          {/* TAB: DASHBOARD */}
          {tab === 'dashboard' && (
            <div className="space-y-6">
              <CashSarBanner settings={settings} role="admin" onManage={openCashSarModal} />
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-3 bg-slate-900 text-white rounded-2xl p-5 flex flex-col justify-between">
                  <div>
                    <div className="text-xs text-slate-400">Total Volume (IDR)</div>
                    <div className="text-2xl font-bold font-mono tabular-nums mt-1 tracking-tight">
                      {fmtIDR(kpis.volumeIdr)}
                    </div>
                  </div>
                  <div className="mt-6 space-y-2 text-xs border-t border-slate-800 pt-4">
                    <RowKV label="Total Saldo Pembeli" value={fmtIDR(kpis.totalBalance)} />
                    <RowKV label="Order Selesai" value={String(kpis.completed)} />
                    <RowKV label="Order Terkirim" value={String(kpis.sent)} />
                    <RowKV label="Order Diproses" value={String(kpis.processing)} />
                    <RowKV label="Order Menunggu" value={String(kpis.pending)} />
                    <RowKV label="Dibatalkan" value={String(kpis.cancelled)} />
                    <RowKV label="PIC / Agen Aktif" value={String(kpis.salesCount)} />
                    <RowKV label="Pengirim Aktif" value={String(kpis.senderCount)} />
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <AdminVolumeChart orders={orders} />
                </div>

                <div className="lg:col-span-3">
                  <AdminCalendarWidget orders={orders} />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Recent Orders */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-sm font-semibold text-slate-900">Pesanan Terbaru</h2>
                    <button onClick={() => selectTab('orders')} className="text-xs text-blue-600 font-medium hover:underline">
                      Semua
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {orders.slice(0, 6).map((o) => (
                      <div key={o.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">{o.customerName}</div>
                          <div className="font-mono text-[11px] text-slate-400">{o.id} · {o.date}</div>
                        </div>
                        <OrderStatusBadge status={o.status} />
                      </div>
                    ))}
                    {orders.length === 0 && (
                      <div className="py-6 text-center text-xs text-slate-500">Belum ada pesanan.</div>
                    )}
                  </div>
                </div>

                {/* Buyers Summary */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-sm font-semibold text-slate-900">Pembeli Terbaru ({customers.length})</h2>
                    <button onClick={() => selectTab('customers')} className="text-xs text-blue-600 font-medium hover:underline">
                      Kelola
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {customers.slice(0, 6).map((c) => (
                      <div key={c.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">{c.name}</div>
                          <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {c.phone} · {c.totalOrders} order
                          </div>
                        </div>
                        <div className="font-mono font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                          {fmtIDR(c.balanceIdr)}
                        </div>
                      </div>
                    ))}
                    {customers.length === 0 && (
                      <div className="py-6 text-center text-xs text-slate-500">Pembeli otomatis tercatat pada pesanan pertama.</div>
                    )}
                  </div>
                </div>

                {/* Recent Audit Activity */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-sm font-semibold text-slate-900">Aktivitas Sistem</h2>
                    <button onClick={() => selectTab('audit')} className="text-xs text-blue-600 font-medium hover:underline">
                      Log Audit
                    </button>
                  </div>
                  <div className="space-y-3">
                    {auditLogs.slice(0, 5).map((l) => (
                      <div key={l.id} className="text-xs border-b border-slate-100 pb-2.5 last:border-none last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{l.action}</span>
                          <span className="text-[11px] text-slate-400 font-mono tabular-nums">{fmtDT(l.createdAt)}</span>
                        </div>
                        <div className="text-slate-600 mt-0.5 line-clamp-2">{l.details}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {l.byName} · {ROLE_LABEL[l.byRole]}
                        </div>
                      </div>
                    ))}
                    {auditLogs.length === 0 && (
                      <div className="py-6 text-center text-xs text-slate-500">Belum ada log aktivitas.</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: ORDERS */}
          {tab === 'orders' && (
            <div className="space-y-6">
              <CashSarBanner settings={settings} role="admin" onManage={openCashSarModal} compact />
              <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
                <div className="mb-5">
                  <h2 className="text-base font-semibold text-slate-900">Buat Pesanan Baru</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pembeli baru otomatis didaftarkan ke CRM berdasarkan nomor WhatsApp pada pembelian pertama.
                  </p>
                </div>
                <OrderForm
                  actor={user}
                  customers={customers}
                  staffList={staffList}
                  defaultKurs={settings?.defaultKurs ?? 4865}
                  costKurs={typeof settings?.costKurs === 'number' ? settings.costKurs : null}
                  onOpenAddStaff={openAddStaffModal}
                />
              </section>

              {pendingDeposits.length > 0 && (
                <section className="bg-amber-50/70 border border-amber-200 rounded-2xl p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-amber-900">
                    Pembayaran &amp; Deposit Menunggu Verifikasi ({pendingDeposits.length})
                  </h2>
                  <TxTable
                    transactions={pendingDeposits}
                    isAdminView
                    businessName={businessLabel}
                    busyTxId={busyTxId}
                    onViewProof={(tx) => setViewProofTx(tx)}
                    onApprove={handleApproveDeposit}
                    onReject={(tx) => {
                      setRejectTx(tx);
                      setRejectReason('');
                    }}
                  />
                </section>
              )}

              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-semibold text-slate-900">
                    Semua Pesanan ({filteredOrders.length})
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <div className="relative flex-1 min-w-[160px] sm:flex-initial">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={orderSearch}
                        onChange={(e) => setOrderSearch(e.target.value)}
                        placeholder="Cari order / nama / WA..."
                        className="h-9 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-xs w-full sm:w-56 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                      />
                    </div>
                    <select
                      value={orderStatusFilter}
                      onChange={(e) => setOrderStatusFilter(e.target.value as 'all' | OrderStatus)}
                      className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                    >
                      <option value="all">Semua Status</option>
                      <option value="pending">Menunggu</option>
                      <option value="processing">Diproses</option>
                      <option value="sent">Terkirim</option>
                      <option value="completed">Selesai</option>
                      <option value="cancelled">Dibatalkan</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const statusText =
                          orderStatusFilter === 'all' ? 'Semua Status' : STATUS_META[orderStatusFilter].label;
                        const q = orderSearch.trim();
                        const filterLabel = q ? `${statusText} · Cari: "${q}"` : statusText;
                        void runPdf(
                          () => exportOrdersReportPdf(filteredOrders, filterLabel, businessLabel),
                          'Laporan pesanan PDF berhasil diunduh.'
                        );
                      }}
                      className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      Unduh PDF
                    </button>
                  </div>
                </div>

                {filteredOrders.length === 0 ? (
                  <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
                    Belum ada pesanan yang cocok.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredOrders.map((o) => (
                      <OrderCard
                        key={o.id}
                        order={o}
                        role="admin"
                        staffList={staffList}
                        businessName={businessLabel}
                        supportPhone={settings?.supportPhone}
                        cashSarBalance={settings?.cashSarBalance ?? 0}
                        onChangeStatus={handleStatusChange}
                        onAssignSender={handleAssignSender}
                        onAssignPaymentBanks={(ord) => setAssignBanksOrder(ord)}
                        onUpdateTermDeposit={handleUpdateTermDeposit}
                        onViewProof={(ord) => setViewProofOrder(ord)}
                        onOpenChat={(ord) => setChatOrder(ord)}
                        onOpenLiveLocation={(ord) => setMapOrder(ord)}
                        onOpenAddStaff={openAddStaffModal}
                      />
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB: LIVE COURIER TRACKING */}
          {tab === 'live' && (
            <AdminLiveFleetPanel
              locations={courierLocations}
              orders={orders}
              onOpenOrderChat={(ord) => setChatOrder(ord)}
              onOpenOrderMap={(ord) => setMapOrder(ord)}
            />
          )}

          {/* TAB: CUSTOMERS CRM */}
          {tab === 'customers' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[180px] sm:flex-initial">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Cari nama atau nomor WhatsApp..."
                    className="h-9 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-xs w-full sm:w-64 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void runPdf(
                        () => exportCustomersReportPdf(filteredCustomers, businessLabel),
                        'Laporan pembeli PDF berhasil diunduh.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    Unduh PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddCustomer(true)}
                    className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Pembeli Manual
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto bg-white border border-slate-200 rounded-2xl">
                <table className="w-full text-left border-collapse text-xs min-w-[860px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                      <th className="py-3 px-4">Pembeli</th>
                      <th className="py-3 px-4">WhatsApp (ID)</th>
                      <th className="py-3 px-4">Registrasi</th>
                      <th className="py-3 px-4">PIC / Agen</th>
                      <th className="py-3 px-4 text-right">Total Order</th>
                      <th className="py-3 px-4 text-right">Total Volume</th>
                      <th className="py-3 px-4 text-right">Saldo (IDR)</th>
                      <th className="py-3 px-4">Email / Akun Google</th>
                      <th className="py-3 px-4 text-right">WA</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCustomers.map((c) => {
                      const linkedUser = c.linkedUid ? usersList.find((u) => u.uid === c.linkedUid) : null;
                      const chatHref = waLink(c.phone, `Halo ${c.name}, kami dari Hamra Exchange.`);
                      return (
                        <tr key={c.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-semibold text-slate-900">{c.name}</td>
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-600">{c.phone}</td>
                          <td className="py-3 px-4 text-slate-600">
                            {c.autoRegistered ? 'Otomatis Order 1' : 'Input Manual'}
                          </td>
                          <td className="py-3 px-4 text-slate-600">{c.assignedSalesName || '—'}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">{c.totalOrders}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">{fmtIDR(c.totalVolumeIdr)}</td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                            {fmtIDR(c.balanceIdr)}
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            {linkedUser ? linkedUser.email : c.email || (c.linkedUid ? 'Tertaut' : 'Belum terdaftar')}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {chatHref ? (
                              <a
                                href={chatHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                WA
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {filteredCustomers.length === 0 && (
                      <tr>
                        <td colSpan={9} className="py-10 text-center text-slate-500">
                          Belum ada data pembeli. Pembeli akan terdaftar otomatis saat pesanan pertama dibuat.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: TRANSACTIONS */}
          {tab === 'transactions' && (
            <div className="space-y-6">
              {pendingDeposits.length > 0 && (
                <section className="bg-amber-50/70 border border-amber-200 rounded-2xl p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-amber-900">
                    Antrean Verifikasi Deposit ({pendingDeposits.length})
                  </h2>
                  <TxTable
                    transactions={pendingDeposits}
                    isAdminView
                    businessName={businessLabel}
                    busyTxId={busyTxId}
                    onViewProof={(tx) => setViewProofTx(tx)}
                    onApprove={handleApproveDeposit}
                    onReject={(tx) => {
                      setRejectTx(tx);
                      setRejectReason('');
                    }}
                  />
                </section>
              )}

              <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <h2 className="text-base font-semibold text-slate-900">Saldo Pembeli</h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowMultiDep((v) => !v);
                        setShowAdj(false);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {showMultiDep ? 'Tutup Deposit Multi-Rekening' : 'Deposit / Bayar Multi-Rekening'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAdj((v) => !v);
                        setShowMultiDep(false);
                      }}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                    >
                      {showAdj ? 'Tutup Penyesuaian' : 'Sesuaikan Saldo'}
                    </button>
                  </div>
                </div>

                {showMultiDep && (
                  <form
                    onSubmit={handleMultiDepSubmit}
                    className="p-4 sm:p-5 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-4"
                  >
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Catat Deposit / Pembayaran Multi-Rekening
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Pilih lebih dari satu rekening tujuan (maks. 5 bank) jika pembeli mentransfer terbagi ke beberapa rekening.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <label className="block space-y-1 min-w-0">
                        <span className="block text-[11px] font-medium text-slate-700">Pembeli *</span>
                        <select
                          value={mdCustId}
                          onChange={(e) => {
                            setMdCustId(e.target.value);
                            setMdOrderId('');
                          }}
                          required
                          className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                        >
                          <option value="">Pilih pembeli...</option>
                          {customers.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} ({fmtIDR(c.balanceIdr)})
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block space-y-1 min-w-0">
                        <span className="block text-[11px] font-medium text-slate-700">Jenis Pencatatan *</span>
                        <select
                          value={mdMode}
                          onChange={(e) => setMdMode(e.target.value as 'deposit' | 'order_payment')}
                          className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                        >
                          <option value="deposit">Deposit Saldo (+ Tambah Saldo)</option>
                          <option value="order_payment">Bayar Order (Transfer Langsung)</option>
                        </select>
                      </label>

                      {mdMode === 'order_payment' ? (
                        <label className="block space-y-1 min-w-0">
                          <span className="block text-[11px] font-medium text-slate-700">No. Order (Opsional)</span>
                          <select
                            value={mdOrderId}
                            onChange={(e) => setMdOrderId(e.target.value)}
                            className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                          >
                            <option value="">Tanpa tautan order</option>
                            {mdCustomerOrders.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.id} · {fmtIDR(o.equivalentIdr)}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : (
                        <label className="block space-y-1 min-w-0">
                          <span className="block text-[11px] font-medium text-slate-700">Metode</span>
                          <select
                            value={mdMethod}
                            onChange={(e) => setMdMethod(e.target.value as TxMethod)}
                            className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                          >
                            <option value="transfer">Transfer Bank</option>
                            <option value="ewallet">E-Wallet</option>
                            <option value="cash">Setor Tunai</option>
                          </select>
                        </label>
                      )}

                      <label className="block space-y-1 min-w-0">
                        <span className="block text-[11px] font-medium text-slate-700">Catatan</span>
                        <input
                          type="text"
                          value={mdNote}
                          onChange={(e) => setMdNote(e.target.value)}
                          placeholder="Contoh: Transfer dibagi BCA & Mandiri"
                          maxLength={LIMITS.NOTE_MAX}
                          className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                        />
                      </label>
                    </div>

                    {activeBanksList.length === 0 ? (
                      <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                        Belum ada rekening bank aktif. Tambahkan rekening di tab <strong>Rekening Bank</strong> terlebih dahulu.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-700">
                            Pilih Rekening Tujuan Transfer (bisa lebih dari 1, maks. 5) *
                          </span>
                          {mdSelectedBankObjs.length > 0 && (
                            <span className="text-xs font-semibold text-emerald-800">
                              {mdSelectedBankObjs.length} rekening dipilih
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {activeBanksList.map((b) => {
                            const checked = mdSelectedBanks.includes(b.id);
                            return (
                              <div
                                key={b.id}
                                className={`p-3 rounded-xl border transition-colors space-y-2 ${
                                  checked
                                    ? 'border-emerald-600 bg-white'
                                    : 'border-slate-200 bg-white/80 hover:border-slate-300'
                                }`}
                              >
                                <label className="flex items-start gap-2.5 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleMdBank(b.id)}
                                    className="mt-0.5 w-4 h-4 accent-emerald-600 rounded"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="text-xs font-semibold text-slate-900">{b.bankName}</div>
                                    <div className="text-[11px] font-mono text-blue-700 font-semibold tabular-nums">
                                      {b.bankAccount}
                                    </div>
                                    <div className="text-[11px] text-slate-500 truncate">a.n {b.bankHolder}</div>
                                  </div>
                                </label>
                                {checked && (
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min="1"
                                    max={LIMITS.MAX_AMOUNT_IDR}
                                    step="1"
                                    value={mdAmounts[b.id] || ''}
                                    onChange={(e) =>
                                      setMdAmounts((prev) => ({ ...prev, [b.id]: e.target.value }))
                                    }
                                    placeholder={`Nominal ke ${b.bankName} (IDR)`}
                                    required
                                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-slate-50 text-base sm:text-xs font-mono tabular-nums focus:outline-none focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-emerald-200/80">
                      <div className="text-xs text-slate-700">
                        Total Gabungan:{' '}
                        <strong className="text-sm font-mono tabular-nums text-emerald-800">
                          {fmtIDR(mdTotalAmount)}
                        </strong>
                        {mdSelectedBankObjs.length > 0 && (
                          <span className="text-slate-500 ml-1">
                            ({mdSelectedBankObjs.length} rekening)
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowMultiDep(false)}
                          className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          disabled={savingMd || !mdCustId || mdSelectedBankObjs.length === 0 || mdTotalAmount <= 0}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {savingMd && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          {savingMd ? 'Menyimpan...' : 'Simpan Transaksi'}
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                {showAdj && (
                  <form
                    onSubmit={handleAdjustSubmit}
                    className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
                  >
                    <label className="block space-y-1 min-w-0">
                      <span className="block text-[11px] font-medium text-slate-600">Pembeli *</span>
                      <select
                        value={adjCustId}
                        onChange={(e) => setAdjCustId(e.target.value)}
                        required
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                      >
                        <option value="">Pilih pembeli...</option>
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({fmtIDR(c.balanceIdr)})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1 min-w-0">
                      <span className="block text-[11px] font-medium text-slate-600">Arah *</span>
                      <select
                        value={adjDir}
                        onChange={(e) => setAdjDir(e.target.value as TxDirection)}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                      >
                        <option value="credit">+ Tambah Saldo</option>
                        <option value="debit">− Kurangi Saldo</option>
                      </select>
                    </label>
                    <label className="block space-y-1 min-w-0">
                      <span className="block text-[11px] font-medium text-slate-600">Nominal (IDR) *</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        step="1"
                        value={adjAmount}
                        onChange={(e) => setAdjAmount(e.target.value)}
                        placeholder="Contoh: 100000"
                        required
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                      />
                    </label>
                    <label className="block space-y-1 min-w-0">
                      <span className="block text-[11px] font-medium text-slate-600">Alasan</span>
                      <input
                        type="text"
                        value={adjNote}
                        onChange={(e) => setAdjNote(e.target.value)}
                        placeholder="Keterangan penyesuaian"
                        maxLength={LIMITS.NOTE_MAX}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={savingAdj}
                      className="w-full h-10 px-4 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {savingAdj ? 'Menyimpan...' : 'Simpan'}
                    </button>
                  </form>
                )}

                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs min-w-[500px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-2.5 px-4">Pembeli</th>
                        <th className="py-2.5 px-4">WhatsApp</th>
                        <th className="py-2.5 px-4 text-right">Saldo Aktif</th>
                        <th className="py-2.5 px-4 text-right">Deposit Pending</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {customers.map((c) => {
                        const pend = pendingDeposits.filter((t) => t.customerId === c.id);
                        const pendSum = pend.reduce((s, t) => s + Number(t.amount || 0), 0);
                        return (
                          <tr key={c.id}>
                            <td className="py-2.5 px-4 font-medium text-slate-900">{c.name}</td>
                            <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">{c.phone}</td>
                            <td className="py-2.5 px-4 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                              {fmtIDR(c.balanceIdr)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700">
                              {pend.length > 0 ? `${pend.length}× (${fmtIDR(pendSum)})` : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-semibold text-slate-900">
                    Buku Besar Transaksi ({transactions.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() =>
                      void runPdf(
                        () => exportTransactionsReportPdf(transactions, businessLabel),
                        'Laporan transaksi PDF berhasil diunduh.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    Unduh PDF
                  </button>
                </div>
                <TxTable
                  transactions={transactions}
                  isAdminView
                  businessName={businessLabel}
                  busyTxId={busyTxId}
                  onViewProof={(tx) => setViewProofTx(tx)}
                  onApprove={handleApproveDeposit}
                  onReject={(tx) => {
                    setRejectTx(tx);
                    setRejectReason('');
                  }}
                />
              </section>
            </div>
          )}

          {/* TAB: PIC / AGEN & PENGIRIM */}
          {tab === 'sales' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Tim PIC / Agen &amp; Pengirim</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Daftarkan email Google anggota atau pembeli — hanya email terdaftar yang diizinkan masuk ke aplikasi.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openAddStaffModal('sales')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah PIC / Agen
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddStaffModal('pengirim')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Pengirim
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddStaffModal('pembeli')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Undang Pembeli
                  </button>
                </div>
              </div>

              {/* Active Team Members */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Anggota Tim Aktif ({teamMembers.length})
                </h3>
                {teamMembers.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                    Belum ada PIC / Agen atau Pengirim aktif. Klik tombol di atas untuk mendaftarkan.
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs min-w-[640px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                          <th className="py-3 px-4">Nama &amp; Email</th>
                          <th className="py-3 px-4">Peran</th>
                          <th className="py-3 px-4">WhatsApp</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {teamMembers.map((m) => {
                          const wa = waLink(m.phone, `Halo ${m.name}, Anda terdaftar sebagai ${ROLE_LABEL[m.role]} di Hamra Exchange.`);
                          return (
                            <tr key={m.uid} className="hover:bg-slate-50">
                              <td className="py-3 px-4">
                                <div className="font-semibold text-slate-900">{m.name}</div>
                                <div className="text-[11px] text-slate-500">{m.email}</div>
                              </td>
                              <td className="py-3 px-4 font-medium text-slate-800">{ROLE_LABEL[m.role]}</td>
                              <td className="py-3 px-4 font-mono tabular-nums text-slate-600">{m.phone || '—'}</td>
                              <td className="py-3 px-4">
                                <span className={m.active ? 'text-emerald-700 font-medium' : 'text-rose-700 font-medium'}>
                                  {m.active ? 'Aktif' : 'Nonaktif'}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {wa && (
                                    <a
                                      href={wa}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                                    >
                                      <MessageCircle className="w-3.5 h-3.5" />
                                      WA
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => openEditUser(m)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    Ubah
                                  </button>
                                  {m.uid !== user.uid && m.email.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL && (
                                    <button
                                      type="button"
                                      onClick={() => setDeletingUser(m)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      Hapus
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Pending Email Invitations */}
              {pendingStaffInvites.length > 0 && (
                <section className="bg-amber-50/60 border border-amber-200 rounded-2xl p-5 space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold text-amber-900">
                      Menunggu Login Pertama ({pendingStaffInvites.length})
                    </h3>
                    <p className="text-xs text-amber-800/80 mt-0.5">
                      Email di bawah ini sudah diundang. Saat mereka masuk dengan Email &amp; Password atau Google, akunnya otomatis aktif sesuai peran.
                    </p>
                  </div>
                  <div className="overflow-x-auto bg-white border border-amber-200 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs min-w-[600px]">
                      <thead>
                        <tr className="bg-amber-50/60 border-b border-amber-200 text-amber-900 font-semibold">
                          <th className="py-2.5 px-4">Nama &amp; Email</th>
                          <th className="py-2.5 px-4">Peran</th>
                          <th className="py-2.5 px-4">WhatsApp</th>
                          <th className="py-2.5 px-4 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pendingStaffInvites.map((inv) => {
                          const sendWa = supportWaLink(
                            inv.phone,
                            buildLoginInviteMessage(inv.name, inv.email, ROLE_LABEL[inv.role], appUrl)
                          );
                          return (
                            <tr key={inv.email}>
                              <td className="py-2.5 px-4">
                                <div className="font-semibold text-slate-900">{inv.name}</div>
                                <div className="text-[11px] text-slate-500">{inv.email}</div>
                              </td>
                              <td className="py-2.5 px-4 font-medium text-slate-800">{ROLE_LABEL[inv.role]}</td>
                              <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">{inv.phone || '—'}</td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <a
                                    href={sendWa}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                    WA
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteInvite(inv)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    Hapus Undangan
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

              {/* PIC / Agen Performance (& optional Commission) Table */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {isCommissionEnabled ? 'Performa & Komisi PIC / Agen' : 'Performa PIC / Agen'}
                  </h3>
                  <div className="flex items-center gap-3">
                    {isCommissionEnabled && (
                      <span className="text-xs text-slate-500 font-mono">
                        Tarif aktif: <strong>{settings?.commissionRate ?? 1}%</strong>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void runPdf(
                          () =>
                            exportSalesCommissionReportPdf(
                              salesSummaryRows,
                              settings?.commissionRate ?? 1,
                              businessLabel,
                              isCommissionEnabled
                            ),
                          isCommissionEnabled
                            ? 'Laporan komisi PIC / Agen PDF berhasil diunduh.'
                            : 'Laporan performa PIC / Agen PDF berhasil diunduh.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      Unduh PDF
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-3 px-4">PIC / Agen</th>
                        <th className="py-3 px-4 text-right">Total</th>
                        <th className="py-3 px-4 text-right">Pending</th>
                        <th className="py-3 px-4 text-right">Diproses</th>
                        <th className="py-3 px-4 text-right">Terkirim</th>
                        <th className="py-3 px-4 text-right">Selesai</th>
                        <th className="py-3 px-4 text-right">Volume Selesai</th>
                        {isCommissionEnabled && <th className="py-3 px-4 text-right">Komisi</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {salesSummaryRows.map((row) => (
                        <tr key={row.uid} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-semibold text-slate-900">
                            {row.name} <span className="text-slate-400 font-normal">· {row.roleLabel}</span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">{row.total}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">{row.pending}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">{row.processing}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">{row.sent}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">{row.completed}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">{fmtIDR(row.volumeIdr)}</td>
                          {isCommissionEnabled && (
                            <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                              {fmtIDR(row.commissionIdr)}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* TAB: USERS & RBAC */}
          {tab === 'users' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
                  {(['all', 'pembeli', 'sales', 'pengirim', 'investor', 'admin'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setUserRoleTab(r)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        userRoleTab === r ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {r === 'all' ? 'Semua' : ROLE_LABEL[r]}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 min-w-[160px] sm:flex-initial">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Cari nama / email / WA..."
                      className="h-9 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-xs w-full sm:w-56 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => openAddStaffModal(userRoleTab === 'all' ? 'sales' : userRoleTab)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Akun / Tim
                  </button>
                </div>
              </div>

              {/* Pending Self-Registered Buyers awaiting verification / rejection */}
              {pendingBuyerRegistrations.length > 0 && (userRoleTab === 'all' || userRoleTab === 'pembeli') && (
                <section className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4 sm:p-5 space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold text-blue-950">
                      Pendaftaran Pembeli Menunggu Verifikasi ({pendingBuyerRegistrations.length})
                    </h3>
                    <p className="text-xs text-blue-900/80 mt-0.5">
                      Pembeli di bawah ini mendaftar mandiri dan belum ditautkan ke profil pelanggan. Anda dapat menerima &amp; menautkan, menangguhkan sementara, atau menghapusnya.
                    </p>
                  </div>
                  <div className="overflow-x-auto bg-white border border-blue-200 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs min-w-[620px]">
                      <thead>
                        <tr className="bg-blue-50/60 border-b border-blue-200 text-blue-900 font-semibold">
                          <th className="py-2.5 px-4">Nama &amp; Email</th>
                          <th className="py-2.5 px-4">WhatsApp</th>
                          <th className="py-2.5 px-4 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pendingBuyerRegistrations.map((u) => (
                          <tr key={u.uid}>
                            <td className="py-2.5 px-4">
                              <div className="font-semibold text-slate-900">{u.name}</div>
                              <div className="text-[11px] text-slate-500">{u.email}</div>
                            </td>
                            <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">{u.phone || '—'}</td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openLinkModal(u)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                                >
                                  <Link2 className="w-3.5 h-3.5" />
                                  Terima &amp; Tautkan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectUserReason('');
                                    setRejectingUser(u);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  Tangguhkan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingUser(u)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  Hapus
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Pending Email Invitations visible right inside Users tab */}
              {(() => {
                const q = userSearch.trim().toLowerCase();
                const visibleInvites = pendingStaffInvites.filter((inv) => {
                  if (userRoleTab !== 'all' && inv.role !== userRoleTab) return false;
                  if (!q) return true;
                  return (
                    inv.name.toLowerCase().includes(q) ||
                    inv.email.toLowerCase().includes(q) ||
                    inv.phone.includes(q)
                  );
                });
                if (visibleInvites.length === 0) return null;
                return (
                  <section className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 sm:p-5 space-y-3">
                    <div>
                      <h3 className="text-sm font-semibold text-amber-900">
                        Menunggu Login Pertama ({visibleInvites.length})
                      </h3>
                      <p className="text-xs text-amber-800/80 mt-0.5">
                        Email di bawah ini sudah diizinkan masuk dan akan otomatis aktif sesuai peran saat login Email &amp; Password atau Google pertama kali.
                      </p>
                    </div>
                    <div className="overflow-x-auto bg-white border border-amber-200 rounded-xl">
                      <table className="w-full text-left border-collapse text-xs min-w-[600px]">
                        <thead>
                          <tr className="bg-amber-50/60 border-b border-amber-200 text-amber-900 font-semibold">
                            <th className="py-2.5 px-4">Nama &amp; Email</th>
                            <th className="py-2.5 px-4">Peran</th>
                            <th className="py-2.5 px-4">WhatsApp</th>
                            <th className="py-2.5 px-4 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {visibleInvites.map((inv) => {
                            const sendWa = supportWaLink(
                              inv.phone,
                              buildLoginInviteMessage(inv.name, inv.email, ROLE_LABEL[inv.role], appUrl)
                            );
                            return (
                              <tr key={inv.email}>
                                <td className="py-2.5 px-4">
                                  <div className="font-semibold text-slate-900">{inv.name}</div>
                                  <div className="text-[11px] text-slate-500">{inv.email}</div>
                                </td>
                                <td className="py-2.5 px-4 font-medium text-slate-800">{ROLE_LABEL[inv.role]}</td>
                                <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">{inv.phone || '—'}</td>
                                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <a
                                      href={sendWa}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                                    >
                                      <MessageCircle className="w-3.5 h-3.5" />
                                      Kirim Akses WA
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteInvite(inv)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      Hapus Undangan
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
                );
              })()}

              <div className="overflow-x-auto bg-white border border-slate-200 rounded-2xl">
                <table className="w-full text-left border-collapse text-xs min-w-[820px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                      <th className="py-3 px-4">Akun Pengguna</th>
                      <th className="py-3 px-4">Peran</th>
                      <th className="py-3 px-4">WhatsApp</th>
                      <th className="py-3 px-4">Profil Pembeli Tertaut</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredUsers.map((u) => {
                      const linkedCust = u.customerId ? customers.find((c) => c.id === u.customerId) : null;
                      const canManageUser =
                        u.uid !== user.uid && u.email.trim().toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL;
                      return (
                        <tr key={u.uid} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{u.name}</div>
                            <div className="text-[11px] text-slate-500">{u.email}</div>
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-800">{ROLE_LABEL[u.role]}</td>
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-600">{u.phone || '—'}</td>
                          <td className="py-3 px-4 text-slate-600">
                            {linkedCust ? `${linkedCust.name} (${linkedCust.phone})` : '—'}
                          </td>
                          <td className="py-3 px-4">
                            <span className={u.active ? 'text-emerald-700 font-medium' : 'text-rose-700 font-medium'}>
                              {u.active ? 'Aktif' : 'Ditangguhkan'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {u.role === 'pembeli' && (
                                <button
                                  type="button"
                                  onClick={() => openLinkModal(u)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                                >
                                  <Link2 className="w-3.5 h-3.5" />
                                  {linkedCust ? 'Ganti Tautan' : 'Tautkan'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditUser(u)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                Atur Akses
                              </button>
                              {canManageUser && u.active && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectUserReason('');
                                    setRejectingUser(u);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  Tangguhkan
                                </button>
                              )}
                              {canManageUser && (
                                <button
                                  type="button"
                                  onClick={() => setDeletingUser(u)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Hapus
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: AUDIT LOG */}
          {tab === 'audit' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm text-slate-600">
                  <ClipboardList className="w-4 h-4" />
                  <span>Log audit bersifat permanen dan tidak dapat diubah atau dihapus.</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 min-w-[160px] sm:flex-initial">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Cari aktivitas..."
                      className="h-9 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-xs w-full sm:w-60 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void runPdf(
                        () => exportAuditLogsReportPdf(filteredAudit, businessLabel),
                        'Laporan log audit PDF berhasil diunduh.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    Unduh PDF
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto bg-white border border-slate-200 rounded-2xl">
                <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                      <th className="py-3 px-4">Waktu</th>
                      <th className="py-3 px-4">Pelaku</th>
                      <th className="py-3 px-4">Kategori</th>
                      <th className="py-3 px-4">Aksi</th>
                      <th className="py-3 px-4">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAudit.map((l) => (
                      <tr key={l.id}>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {fmtDT(l.createdAt)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-semibold text-slate-900">{l.byName}</span>
                          <span className="text-slate-400 ml-1">· {ROLE_LABEL[l.byRole]}</span>
                        </td>
                        <td className="py-3 px-4 capitalize text-slate-600">{l.category}</td>
                        <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">{l.action}</td>
                        <td className="py-3 px-4 text-slate-600">{l.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* TAB: SETTINGS & MULTI-BANK */}
          {tab === 'settings' && (
            <div className="space-y-6">
              <CashSarBanner settings={settings} role="admin" onManage={openCashSarModal} />
              <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-5 h-5 text-slate-700" />
                    <h2 className="text-base font-semibold text-slate-900">Rekening Penerima Deposit ({banks.length})</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingBank({ bankName: '', bankAccount: '', bankHolder: '', active: true })}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Rekening
                  </button>
                </div>

                {editingBank && (
                  <form onSubmit={handleSaveBank} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="text-xs font-semibold text-slate-800">
                      {editingBank.id ? 'Edit Rekening Bank' : 'Tambah Rekening Bank Baru'}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="block space-y-1 min-w-0">
                        <span className="block text-[11px] font-medium text-slate-600">Nama Bank *</span>
                        <input
                          type="text"
                          value={editingBank.bankName}
                          onChange={(e) => setEditingBank({ ...editingBank, bankName: e.target.value })}
                          placeholder="BCA / BRI / BSI"
                          maxLength={LIMITS.BANK_NAME_MAX}
                          required
                          className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                        />
                      </label>
                      <label className="block space-y-1 min-w-0">
                        <span className="block text-[11px] font-medium text-slate-600">Nomor Rekening *</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={editingBank.bankAccount}
                          onChange={(e) => setEditingBank({ ...editingBank, bankAccount: e.target.value })}
                          placeholder="1234567890"
                          maxLength={LIMITS.BANK_ACCOUNT_MAX}
                          required
                          className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                        />
                      </label>
                      <label className="block space-y-1 min-w-0">
                        <span className="block text-[11px] font-medium text-slate-600">Atas Nama *</span>
                        <input
                          type="text"
                          value={editingBank.bankHolder}
                          onChange={(e) => setEditingBank({ ...editingBank, bankHolder: e.target.value })}
                          placeholder="Nama pemilik rekening"
                          maxLength={LIMITS.BANK_HOLDER_MAX}
                          required
                          className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editingBank.active}
                          onChange={(e) => setEditingBank({ ...editingBank, active: e.target.checked })}
                          className="accent-emerald-600"
                        />
                        Aktif (tampil di formulir deposit pembeli)
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingBank(null)}
                          className="px-3 py-1.5 text-xs text-slate-600 border border-slate-300 rounded-lg bg-white hover:bg-slate-50"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          disabled={savingBank}
                          className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                        >
                          {savingBank ? 'Menyimpan...' : 'Simpan'}
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {banks.map((b) => (
                    <div key={b.id} className="p-4 rounded-xl border border-slate-200 bg-white flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-slate-900">{b.bankName}</span>
                          <span className={`text-[11px] font-medium ${b.active ? 'text-emerald-700' : 'text-slate-400'}`}>
                            {b.active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>
                        <div className="font-mono text-sm font-semibold text-blue-700 tabular-nums mt-1">
                          {b.bankAccount}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">a.n {b.bankHolder}</div>
                      </div>
                      <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingBank({
                              id: b.id,
                              bankName: b.bankName,
                              bankAccount: b.bankAccount,
                              bankHolder: b.bankHolder,
                              active: b.active,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBank(b)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          Hapus
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
                <h2 className="text-base font-semibold text-slate-900 mb-4">Pengaturan Kurs, WhatsApp CS &amp; Komisi</h2>
                <form onSubmit={handleSaveSettings} className="space-y-4 max-w-2xl">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block space-y-1.5 min-w-0">
                      <span className="block text-xs font-medium text-slate-600">Nama Usaha</span>
                      <input
                        type="text"
                        value={bizName}
                        onChange={(e) => setBizName(e.target.value)}
                        maxLength={LIMITS.NAME_MAX}
                        required
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                      />
                    </label>
                    <label className="block space-y-1.5 min-w-0">
                      <span className="block text-xs font-medium text-slate-600">No. WhatsApp Admin / CS (opsional)</span>
                      <input
                        type="tel"
                        inputMode="tel"
                        value={supportPhoneInput}
                        onChange={(e) => setSupportPhoneInput(e.target.value)}
                        placeholder="08xxxxxxxxxx (tampil di halaman login)"
                        maxLength={22}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                      />
                    </label>
                    <label className="block space-y-1.5 min-w-0">
                      <span className="block text-xs font-medium text-slate-600">Kurs Jual Default (IDR / SAR)</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={LIMITS.MIN_KURS}
                        max={LIMITS.MAX_KURS}
                        step="1"
                        value={defaultKurs}
                        onChange={(e) => setDefaultKurs(e.target.value)}
                        required
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                      />
                    </label>
                    <label className="block space-y-1.5 min-w-0">
                      <span className="block text-xs font-medium text-slate-600">
                        Kurs Modal / Beli (IDR / SAR — untuk Investor)
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={LIMITS.MIN_KURS}
                        max={LIMITS.MAX_KURS}
                        step="1"
                        value={costKurs}
                        onChange={(e) => setCostKurs(e.target.value)}
                        placeholder="Contoh: 4800"
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                      />
                      <span className="block text-[11px] text-slate-500">
                        Selisih Kurs Jual − Kurs Modal dihitung real-time sebagai margin di halaman Investor.
                      </span>
                    </label>
                    <label className="block space-y-1.5 min-w-0 sm:col-span-2">
                      <span className="block text-xs font-medium text-slate-600">
                        Komisi PIC / Agen (%) {commEnabled ? '' : '(Nonaktif)'}
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max={LIMITS.MAX_COMMISSION}
                        step="0.1"
                        value={commRate}
                        disabled={!commEnabled}
                        onChange={(e) => setCommRate(e.target.value)}
                        required
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-100 disabled:text-slate-400"
                      />
                    </label>
                  </div>

                  <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={commEnabled}
                      onChange={(e) => setCommEnabled(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-emerald-600 rounded"
                    />
                    <div className="text-xs leading-relaxed">
                      <div className="font-semibold text-slate-900">Aktifkan Komisi PIC / Agen (Opsional)</div>
                      <div className="text-slate-500">
                        Jika dinonaktifkan, kolom komisi tidak akan ditampilkan di dasbor PIC / Agen, tabel performa, maupun laporan PDF.
                      </div>
                    </div>
                  </label>

                  <div>
                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                    >
                      {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}
                    </button>
                  </div>
                </form>
              </section>
            </div>
          )}
        </main>
      </div>

      {/* MODALS */}
      {viewProofOrder?.senderProofId && (
        <ProofViewerModal
          proofId={viewProofOrder.senderProofId}
          title={`Bukti Penyerahan — ${viewProofOrder.id}`}
          meta={`Penerima: ${viewProofOrder.customerName}`}
          onClose={() => setViewProofOrder(null)}
        />
      )}

      {viewProofTx && (() => {
        const firstProofId =
          viewProofTx.proofId || viewProofTx.bankSplits?.find((s) => Boolean(s.proofId))?.proofId || null;
        if (!firstProofId) return null;
        return (
          <ProofViewerModal
            proofId={firstProofId}
            title={`Bukti Deposit — ${viewProofTx.userName}`}
            meta={`Nominal: ${fmtIDR(viewProofTx.amount)}`}
            bankSnapshot={viewProofTx.bankSnapshot}
            bankSplits={viewProofTx.bankSplits}
            onClose={() => setViewProofTx(null)}
          />
        );
      })()}

      {rejectTx && (
        <Modal
          title="Tolak Permintaan Deposit"
          subtitle={`${rejectTx.userName} · ${fmtIDR(rejectTx.amount)}`}
          onClose={() => setRejectTx(null)}
        >
          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-600">Alasan Penolakan</span>
              <input
                type="text"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Contoh: Dana belum masuk mutasi rekening"
                maxLength={300}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTx(null)}
                className="px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyTxId === rejectTx.id}
                onClick={handleRejectConfirm}
                className="px-4 py-2 text-sm font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50"
              >
                Konfirmasi Tolak
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showAddCustomer && (
        <Modal title="Tambah Pembeli Manual" onClose={() => setShowAddCustomer(false)}>
          <form onSubmit={handleAddCustomer} className="space-y-3.5">
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">Nama Lengkap Pembeli *</span>
              <input
                type="text"
                value={custName}
                onChange={(e) => setCustName(e.target.value)}
                placeholder="Nama lengkap pembeli"
                maxLength={LIMITS.NAME_MAX}
                required
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">No. WhatsApp *</span>
              <input
                type="tel"
                inputMode="tel"
                value={custPhone}
                onChange={(e) => setCustPhone(e.target.value)}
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
                value={custEmail}
                onChange={(e) => setCustEmail(e.target.value)}
                placeholder="pembeli@gmail.com (agar bisa login)"
                maxLength={200}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">PIC / Agen Penanggung Jawab</span>
              <select
                value={custSalesId}
                onChange={(e) => setCustSalesId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              >
                <option value="">Default (Admin)</option>
                {staffList
                  .filter((s) => s.active && (s.role === 'sales' || s.role === 'admin'))
                  .map((s) => (
                    <option key={s.uid} value={s.uid}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">Catatan (opsional)</span>
              <input
                type="text"
                value={custNotes}
                onChange={(e) => setCustNotes(e.target.value)}
                placeholder="Catatan tambahan"
                maxLength={500}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddCustomer(false)}
                className="px-4 py-2 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingCust}
                className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {savingCust ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {editingUser && (
        <Modal
          title="Atur Hak Akses Pengguna"
          subtitle={editingUser.email}
          onClose={() => setEditingUser(null)}
        >
          <form onSubmit={handleSaveUser} className="space-y-4">
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">Nama Lengkap</span>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                maxLength={LIMITS.NAME_MAX}
                required
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">No. WhatsApp</span>
              <input
                type="tel"
                inputMode="tel"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                maxLength={22}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">Peran (Role)</span>
              <select
                value={editRole}
                disabled={editingUser.email === BOOTSTRAP_ADMIN_EMAIL}
                onChange={(e) => setEditRole(e.target.value as UserRole)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm bg-white disabled:opacity-60 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              >
                <option value="pembeli">Pembeli</option>
                <option value="sales">PIC / Agen</option>
                <option value="pengirim">Pengirim / Kurir</option>
                <option value="investor">Investor</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            {editRole === 'investor' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
                <label className="block space-y-1">
                  <span className="block text-xs font-medium text-indigo-950">Modal Investasi (IDR)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    value={editInvCapital}
                    onChange={(e) => setEditInvCapital(e.target.value)}
                    placeholder="Contoh: 50000000"
                    className="w-full h-9 px-3 rounded-lg bg-white border border-indigo-200 text-xs font-mono tabular-nums focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="block text-xs font-medium text-indigo-950">Porsi Bagi Hasil (%)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="100"
                    step="0.5"
                    value={editInvShare}
                    onChange={(e) => setEditInvShare(e.target.value)}
                    placeholder="Contoh: 30"
                    className="w-full h-9 px-3 rounded-lg bg-white border border-indigo-200 text-xs font-mono tabular-nums focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15"
                  />
                </label>
              </div>
            )}
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={editActive}
                disabled={editingUser.email === BOOTSTRAP_ADMIN_EMAIL}
                onChange={(e) => setEditActive(e.target.checked)}
                className="accent-emerald-600"
              />
              Akun Aktif
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1.5">
                {editingUser.uid !== user.uid && editingUser.email.trim().toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL && (
                  <>
                    {editingUser.active && (
                      <button
                        type="button"
                        onClick={() => {
                          setRejectUserReason('');
                          setRejectingUser(editingUser);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Tangguhkan
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeletingUser(editingUser)}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus
                    </button>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  {savingUser ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {linkingUser && (
        <Modal
          title="Tautkan Akun Google ke Data Pembeli"
          subtitle={`${linkingUser.name} (${linkingUser.email})`}
          onClose={() => setLinkingUser(null)}
          maxWidthClass="max-w-md"
        >
          <form onSubmit={handleLinkCustomer} className="space-y-4">
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setLinkMode('create')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  linkMode === 'create' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Buat Profil Baru
              </button>
              <button
                type="button"
                onClick={() => setLinkMode('existing')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  linkMode === 'existing' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pilih Profil CRM ({customers.length})
              </button>
            </div>

            {linkMode === 'create' ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Buat profil pembeli baru langsung dari akun ini (atau otomatis sinkron jika nomor WhatsApp sudah ada di CRM).
                </p>
                <label className="block space-y-1">
                  <span className="block text-xs font-medium text-slate-600">Nama Lengkap Pembeli *</span>
                  <input
                    type="text"
                    value={linkNewName}
                    onChange={(e) => setLinkNewName(e.target.value)}
                    placeholder="Contoh: Ahmad Ufuq"
                    maxLength={LIMITS.NAME_MAX}
                    required
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="block text-xs font-medium text-slate-600">No. WhatsApp Pembeli *</span>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={linkNewPhone}
                    onChange={(e) => setLinkNewPhone(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    maxLength={22}
                    required
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                </label>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Pilih data pembeli (CRM) yang sudah ada. Semua riwayat pesanan dan transaksi pembeli tersebut akan otomatis tersinkron ke akun Google ini.
                </p>
                {customers.length === 0 ? (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    Belum ada profil pembeli di CRM. Gunakan tab <strong>Buat Profil Baru</strong> di atas untuk membuat dan langsung menautkan akun ini.
                  </div>
                ) : (
                  <select
                    aria-label="Profil pembeli"
                    value={selectedLinkCustId}
                    onChange={(e) => setSelectedLinkCustId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  >
                    <option value="">Pilih profil pembeli...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.phone} (Saldo {fmtIDR(c.balanceIdr)})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setLinkingUser(null)}
                className="px-4 py-2 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={
                  linkingBusy ||
                  (linkMode === 'existing' ? !selectedLinkCustId : !linkNewName.trim() || !linkNewPhone.trim())
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed"
              >
                {linkingBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                {linkingBusy
                  ? 'Menautkan...'
                  : linkMode === 'create'
                    ? 'Buat & Tautkan'
                    : 'Tautkan & Sinkronkan'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showAddStaff && (
        <Modal
          title={createdCreds ? 'Akun Berhasil Dibuat' : 'Buat Akun Baru'}
          subtitle={
            createdCreds
              ? 'Bagikan informasi login di bawah kepada pengguna. Tautan verifikasi juga telah dikirim ke emailnya.'
              : 'Buat akun Kurir (Pengirim), PIC / Agen, Investor, Admin, atau Pembeli langsung dengan Email & Password.'
          }
          onClose={() => {
            setShowAddStaff(false);
            setCreatedCreds(null);
          }}
          maxWidthClass="max-w-md"
        >
          {createdCreds ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2 text-xs">
                <div className="font-semibold text-emerald-900">
                  {createdCreds.name} · {createdCreds.roleLabel}
                </div>
                <div className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-emerald-200">
                  <span className="text-slate-500">Email</span>
                  <span className="font-mono font-semibold text-slate-900 break-all">{createdCreds.email}</span>
                </div>
                <div className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-emerald-200">
                  <span className="text-slate-500">Password Awal</span>
                  <span className="font-mono font-bold text-slate-900">{createdCreds.password}</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const msg = buildLoginInviteMessage(
                      createdCreds.name,
                      createdCreds.email,
                      createdCreds.roleLabel,
                      window.location.origin,
                      createdCreds.password
                    );
                    try {
                      await navigator.clipboard.writeText(msg);
                      notify('Info login & password awal disalin.', 'success');
                    } catch {
                      notify('Gagal menyalin pesan.', 'error');
                    }
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Salin Info Login
                </button>
                <a
                  href={
                    (createdCreds.phone
                      ? waLink(
                          createdCreds.phone,
                          buildLoginInviteMessage(
                            createdCreds.name,
                            createdCreds.email,
                            createdCreds.roleLabel,
                            window.location.origin,
                            createdCreds.password
                          )
                        )
                      : null) ||
                    `https://wa.me/?text=${encodeURIComponent(
                      buildLoginInviteMessage(
                        createdCreds.name,
                        createdCreds.email,
                        createdCreds.roleLabel,
                        window.location.origin,
                        createdCreds.password
                      )
                    )}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Kirim via WhatsApp
                </a>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCreatedCreds(null)}
                  className="px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                >
                  Buat Akun Lain
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddStaff(false);
                    setCreatedCreds(null);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                >
                  Selesai
                </button>
              </div>
            </div>
          ) : (
          <form onSubmit={handleSaveStaff} className="space-y-4">
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1 p-1 bg-slate-100 rounded-lg">
              {(['admin', 'sales', 'pengirim', 'investor', 'pembeli'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setStaffRoleInput(r)}
                  className={`py-2 text-[11px] font-semibold rounded-md transition-colors ${
                    staffRoleInput === r ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {r === 'admin'
                    ? 'Admin'
                    : r === 'sales'
                      ? 'PIC/Agen'
                      : r === 'pengirim'
                        ? 'Pengirim'
                        : r === 'investor'
                          ? 'Investor'
                          : 'Pembeli'}
                </button>
              ))}
            </div>

            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">Nama Lengkap *</span>
              <input
                type="text"
                value={staffNameInput}
                onChange={(e) => setStaffNameInput(e.target.value)}
                placeholder={
                  staffRoleInput === 'admin'
                    ? 'Contoh: Admin Hamra'
                    : staffRoleInput === 'sales'
                      ? 'Contoh: Budi Santoso'
                      : staffRoleInput === 'pengirim'
                        ? 'Contoh: Hasan Kurir'
                        : staffRoleInput === 'investor'
                          ? 'Contoh: H. Abdullah'
                          : 'Contoh: Ahmad Ufuq'
                }
                maxLength={LIMITS.NAME_MAX}
                required
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>

            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">Alamat Email *</span>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                value={staffEmailInput}
                onChange={(e) => setStaffEmailInput(e.target.value)}
                placeholder="contoh@gmail.com"
                maxLength={200}
                required
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
              {staffEmailInput.trim().includes('@') && (
                <span className="block text-[11px] pt-0.5 text-slate-500">
                  {usersList.some((u) => u.email.trim().toLowerCase() === staffEmailInput.trim().toLowerCase())
                    ? 'Akun sudah terdaftar — peran akan langsung diperbarui sekarang.'
                    : 'Isi Password Awal di bawah untuk langsung membuat akun login.'}
                </span>
              )}
            </label>

            {!usersList.some(
              (u) => u.email.trim().toLowerCase() === staffEmailInput.trim().toLowerCase()
            ) && (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-xs font-medium text-slate-600">
                    Password Awal (min. 6 karakter)
                  </span>
                  <button
                    type="button"
                    onClick={generateInitialPassword}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                  >
                    <KeyRound className="w-3 h-3" />
                    Buat Acak
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={staffShowPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={staffPasswordInput}
                    onChange={(e) => setStaffPasswordInput(e.target.value)}
                    placeholder="Isi agar bisa langsung login Email & Password"
                    minLength={staffPasswordInput ? 6 : undefined}
                    maxLength={64}
                    className="w-full h-10 pl-3 pr-10 rounded-lg border border-slate-300 text-base sm:text-sm font-mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setStaffShowPassword((v) => !v)}
                    aria-label={staffShowPassword ? 'Sembunyikan password' : 'Lihat password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                  >
                    {staffShowPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <span className="block text-[11px] text-slate-500">
                  Admin tidak akan ter-logout saat membuat akun. Kosongkan jika hanya ingin mendaftarkan undangan email.
                </span>
              </div>
            )}

            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">
                No. WhatsApp {staffRoleInput === 'pembeli' ? '*' : '(opsional)'}
              </span>
              <input
                type="tel"
                inputMode="tel"
                value={staffPhoneInput}
                onChange={(e) => setStaffPhoneInput(e.target.value)}
                placeholder="08xxxxxxxxxx"
                maxLength={22}
                required={staffRoleInput === 'pembeli'}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
              {staffRoleInput === 'pembeli' && (
                <span className="block text-[11px] text-emerald-700">
                  Profil saldo &amp; riwayat transaksi pembeli dibuat otomatis sehingga tidak perlu ditautkan manual.
                </span>
              )}
            </label>

            {staffRoleInput === 'investor' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
                <label className="block space-y-1">
                  <span className="block text-xs font-medium text-indigo-950">Modal Investasi (IDR)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    value={staffInvCapital}
                    onChange={(e) => setStaffInvCapital(e.target.value)}
                    placeholder="Contoh: 50000000"
                    className="w-full h-9 px-3 rounded-lg bg-white border border-indigo-200 text-xs font-mono tabular-nums focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="block text-xs font-medium text-indigo-950">Porsi Bagi Hasil (%)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="100"
                    step="0.5"
                    value={staffInvShare}
                    onChange={(e) => setStaffInvShare(e.target.value)}
                    placeholder="Contoh: 30"
                    className="w-full h-9 px-3 rounded-lg bg-white border border-indigo-200 text-xs font-mono tabular-nums focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15"
                  />
                </label>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAddStaff(false)}
                className="px-4 py-2 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingStaff}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {savingStaff && <Loader2 className="w-4 h-4 animate-spin" />}
                {savingStaff ? 'Menyimpan...' : `Simpan ${ROLE_LABEL[staffRoleInput]}`}
              </button>
            </div>
          </form>
          )}
        </Modal>
      )}

      {rejectingUser && (
        <Modal
          title="Tangguhkan / Nonaktifkan Sementara"
          subtitle={`${rejectingUser.name} (${rejectingUser.email})`}
          onClose={() => {
            setRejectingUser(null);
            setRejectUserReason('');
          }}
          maxWidthClass="max-w-md"
        >
          <form onSubmit={confirmRejectUser} className="space-y-4">
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
              Akun ini akan dinonaktifkan sementara sehingga <strong>tidak bisa masuk</strong> ke aplikasi sampai Anda mengaktifkannya kembali lewat tombol <strong>Atur Akses</strong>. Riwayat transaksi tetap aman.
            </div>
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">Alasan Penangguhan (opsional)</span>
              <input
                type="text"
                value={rejectUserReason}
                onChange={(e) => setRejectUserReason(e.target.value)}
                maxLength={240}
                placeholder="Contoh: Menunggu verifikasi data pembeli"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-600/15"
              />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setRejectingUser(null);
                  setRejectUserReason('');
                }}
                className="px-4 py-2 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={rejectingUserBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50"
              >
                {rejectingUserBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                Tangguhkan Akun
              </button>
            </div>
          </form>
        </Modal>
      )}

      {deletingUser && (
        <Modal
          title="Hapus Pengguna Permanen"
          subtitle={`${deletingUser.name} (${deletingUser.email})`}
          onClose={() => setDeletingUser(null)}
          maxWidthClass="max-w-md"
        >
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 leading-relaxed space-y-1.5">
              <p>
                Profil pengguna <strong>{deletingUser.name}</strong> ({ROLE_LABEL[deletingUser.role]}) akan dihapus dari daftar pengguna aplikasi.
              </p>
              <p>
                Data pelanggan dan riwayat transaksi/pesanan tetap tersimpan aman. Jika Anda hanya ingin menonaktifkan sementara agar akun tidak bisa masuk, gunakan tombol <strong>Tangguhkan</strong> saja.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeletingUser(null)}
                className="px-4 py-2 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingUserBusy}
                onClick={confirmDeleteUser}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingUserBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                Hapus Pengguna
              </button>
            </div>
          </div>
        </Modal>
      )}

      {deletingInvite && (
        <Modal
          title="Batalkan / Hapus Undangan Pendaftaran"
          subtitle={`${deletingInvite.name} (${deletingInvite.email})`}
          onClose={() => setDeletingInvite(null)}
          maxWidthClass="max-w-md"
        >
          <div className="space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Undangan akses untuk <strong>{deletingInvite.name}</strong> ({ROLE_LABEL[deletingInvite.role]}) akan dihapus.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeletingInvite(null)}
                className="px-4 py-2 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingInviteBusy}
                onClick={confirmDeleteInvite}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingInviteBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                Hapus Undangan
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showCashSarModal && (
        <Modal
          title="Atur Saldo & Kurs (Modal / Harga Jual)"
          subtitle="Input SAR otomatis mengkonversi ke IDR dan sebaliknya. Tampilan Admin & Investor hanya menampilkan Saldo Modal & Saldo Harga Jual."
          onClose={() => setShowCashSarModal(false)}
          maxWidthClass="max-w-xl"
        >
          <form onSubmit={handleSaveCashSar} className="space-y-4">
            {/* Live Preview: ONLY Saldo Modal & Saldo Harga Jual */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div className="p-2.5 rounded-lg bg-white border border-blue-200/80">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-800">
                  Preview Saldo Modal
                </div>
                <div className="font-mono font-bold text-base text-slate-900 tabular-nums mt-0.5">
                  {previewNextSar < 0
                    ? 'Saldo tidak cukup'
                    : previewCostKurs > 0
                      ? fmtIDR(previewSaldoModalIdr)
                      : 'Kurs Modal belum diisi'}
                </div>
                <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                  {previewNextSar >= 0 ? `${fmtSAR(previewNextSar)}` : '—'}
                  {previewCostKurs > 0 ? ` · ${fmtIDR(previewCostKurs)}/SAR` : ''}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-emerald-200/80">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
                  Preview Saldo Harga Jual
                </div>
                <div className="font-mono font-bold text-base text-emerald-700 tabular-nums mt-0.5">
                  {previewNextSar < 0 ? 'Saldo tidak cukup' : fmtIDR(previewSaldoJualIdr)}
                </div>
                <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                  {previewNextSar >= 0 ? `${fmtSAR(previewNextSar)}` : '—'} · {fmtIDR(previewKurs)}/SAR
                </div>
              </div>
            </div>

            {/* Mode Switch */}
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-600">Pilih Aksi Perubahan Stok</span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'add', label: 'Tambah (+)' },
                    { id: 'subtract', label: 'Kurangi (−)' },
                    { id: 'set', label: 'Atur Langsung' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSarMode(opt.id)}
                    className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                      sarMode === opt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Bidirectional SAR <-> IDR Converter */}
            <div className="p-3.5 rounded-xl border border-slate-200 space-y-3 bg-white">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                <span>
                  {sarMode === 'add'
                    ? 'Nominal Tambah (Konversi Otomatis SAR ⇄ IDR)'
                    : sarMode === 'subtract'
                      ? 'Nominal Kurang (Konversi Otomatis SAR ⇄ IDR)'
                      : 'Set Total Stok Baru (Konversi Otomatis SAR ⇄ IDR)'}
                </span>
                <span className="text-[11px] font-normal text-slate-500">
                  Saat ini: {fmtSAR(currentCashSar)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-2.5">
                <label className="block space-y-1">
                  <span className="block text-[11px] font-medium text-slate-600">Nominal dalam SAR</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max={LIMITS.MAX_CASH_SAR}
                    step="any"
                    value={sarAmount}
                    onChange={(e) => handleSarInputChange(e.target.value)}
                    placeholder="Contoh: 10000"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                </label>

                <div className="hidden sm:flex items-center justify-center h-10 px-1 text-slate-400">
                  <ArrowLeftRight className="w-4 h-4" />
                </div>

                <label className="block space-y-1">
                  <span className="block text-[11px] font-medium text-slate-600">
                    Nominal dalam IDR (setara kurs jual)
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max={LIMITS.MAX_CASH_IDR}
                    step="1"
                    value={idrAmount}
                    onChange={(e) => handleIdrInputChange(e.target.value)}
                    placeholder="Contoh: 48650000"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="block text-xs font-medium text-slate-600">
                  Kurs Modal / Beli (IDR per 1 SAR)
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={LIMITS.MIN_KURS}
                  max={LIMITS.MAX_KURS}
                  step="1"
                  value={sarNextCostKurs}
                  onChange={(e) => setSarNextCostKurs(e.target.value)}
                  placeholder="Contoh: 4800"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </label>

              <label className="block space-y-1">
                <span className="block text-xs font-medium text-slate-600">
                  Kurs Harga Jual / Hari Ini (IDR per 1 SAR) *
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={LIMITS.MIN_KURS}
                  max={LIMITS.MAX_KURS}
                  step="1"
                  value={sarNextKurs}
                  onChange={(e) => handleSellKursChange(e.target.value)}
                  placeholder="Contoh: 4865"
                  required
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">Catatan (opsional)</span>
              <input
                type="text"
                value={sarNote}
                onChange={(e) => setSarNote(e.target.value)}
                placeholder="Contoh: Update saldo pagi & kurs harian"
                maxLength={160}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCashSarModal(false)}
                className="px-4 py-2 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingCashSar || previewNextSar < 0}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
              >
                {savingCashSar && <Loader2 className="w-4 h-4 animate-spin" />}
                {savingCashSar ? 'Menyimpan...' : 'Simpan & Publikasikan'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {assignBanksOrder && (
        <AssignPaymentBanksModal
          admin={user}
          order={assignBanksOrder}
          banks={banks}
          onClose={() => setAssignBanksOrder(null)}
        />
      )}

      {chatOrder && (
        <OrderChatModal
          order={chatOrder}
          user={user}
          initialChannel="delivery"
          onClose={() => setChatOrder(null)}
          onOpenLiveLocation={() => {
            const ord = chatOrder;
            setChatOrder(null);
            setMapOrder(ord);
          }}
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

function RowKV({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-slate-400">{label}</span>
      <span className="font-mono font-semibold text-white tabular-nums">{value}</span>
    </div>
  );
}
