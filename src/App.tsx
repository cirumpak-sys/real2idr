import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { Loader2, LogOut, ShieldAlert } from 'lucide-react';
import {
  auth,
  db,
  extractFriendlyError,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './firebase';
import { ensureUserProfile, fetchPublicContact } from './lib/services';
import { toMillis } from './lib/format';
import {
  ROLE_LABEL,
  type AuditLogRecord,
  type BankAccount,
  type CourierLocationRecord,
  type CustomerRecord,
  type GlobalSettings,
  type OrderRecord,
  type PublicContact,
  type StaffDirectoryEntry,
  type StaffInviteRecord,
  type TransactionRecord,
  type UserProfile,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider, useToast } from './components/ToastProvider';
import { LoginView } from './components/LoginView';
import { AdminDashboard } from './components/AdminDashboard';
import { SalesView } from './components/SalesView';
import { BuyerView } from './components/BuyerView';
import { SenderView } from './components/SenderView';
import { InvestorView } from './components/InvestorView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { BrandLogo } from './components/BrandLogo';

function sortByCreatedDesc<T extends { createdAt?: Parameters<typeof toMillis>[0] }>(items: T[]): T[] {
  return [...items].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
}

function AppShell() {
  const { notify } = useToast();
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unregisteredEmail, setUnregisteredEmail] = useState<string | null>(null);
  const [publicContact, setPublicContact] = useState<PublicContact | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [banks, setBanks] = useState<BankAccount[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [staffList, setStaffList] = useState<StaffDirectoryEntry[]>([]);
  const [staffInvites, setStaffInvites] = useState<StaffInviteRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [courierLocations, setCourierLocations] = useState<CourierLocationRecord[]>([]);
  const [settings, setSettings] = useState<GlobalSettings | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    void testConnection();
    void fetchPublicContact().then((data) => {
      if (data) setPublicContact(data);
    });
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setDataError(null);
      if (!fbUser) {
        setProfile(null);
        setOrders([]);
        setCustomers([]);
        setTransactions([]);
        setBanks([]);
        setUsersList([]);
        setStaffList([]);
        setStaffInvites([]);
        setAuditLogs([]);
        setCourierLocations([]);
        setSettings(null);
        setAuthReady(true);
        return;
      }

      if (!fbUser.emailVerified) {
        setAuthError('Email Google Anda belum terverifikasi. Gunakan akun Google terverifikasi.');
        await signOutUser();
        setAuthReady(true);
        return;
      }

      try {
        const ensured = await ensureUserProfile(fbUser);
        setProfile(ensured);
        setAuthError(null);
        setUnregisteredEmail(null);
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err);
        if (raw.startsWith('UNREGISTERED_EMAIL:')) {
          const rejectedEmail = raw.slice('UNREGISTERED_EMAIL:'.length) || fbUser.email || '';
          setUnregisteredEmail(rejectedEmail);
          setAuthError(
            `Email ${rejectedEmail} belum terdaftar di sistem. Silakan hubungi Admin atau PIC / Agen untuk pendaftaran akun.`
          );
          setProfile(null);
          await signOutUser();
        } else {
          setUnregisteredEmail(null);
          setAuthError(extractFriendlyError(err));
          setProfile(null);
        }
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  const uid = profile?.uid ?? null;
  const role = profile?.role ?? null;
  const isActive = profile?.active ?? false;

  // Live profile sync (so role promotion / buyer account linking applies instantly!)
  useEffect(() => {
    if (!authReady || !uid) return;
    const path = `users/${uid}`;
    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (err) => {
        setDataError(extractFriendlyError(err));
        handleFirestoreError(err, OperationType.GET, path);
      }
    );
    return unsub;
  }, [authReady, uid]);

  // Global settings + Banks (readable by all verified users)
  useEffect(() => {
    if (!authReady || !uid || !isActive) return;

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'global'),
      (snap) => {
        if (snap.exists()) setSettings(snap.data() as GlobalSettings);
      },
      (err) => {
        console.error(err);
      }
    );

    const unsubBanks = onSnapshot(
      query(collection(db, 'banks'), limit(50)),
      (snap) => {
        setBanks(snap.docs.map((d) => d.data() as BankAccount));
      },
      (err) => {
        setDataError(extractFriendlyError(err));
        handleFirestoreError(err, OperationType.LIST, 'banks');
      }
    );

    return () => {
      unsubSettings();
      unsubBanks();
    };
  }, [authReady, uid, isActive]);

  // Role-scoped operational listeners
  useEffect(() => {
    if (!authReady || !uid || !role || !isActive) return;
    const cleanups: (() => void)[] = [];

    const onSnapError = (path: string) => (err: unknown) => {
      setDataError(extractFriendlyError(err));
      handleFirestoreError(err, OperationType.LIST, path);
    };

    if (role === 'admin') {
      cleanups.push(
        onSnapshot(
          query(collection(db, 'orders'), limit(200)),
          (snap) => setOrders(sortByCreatedDesc(snap.docs.map((d) => d.data() as OrderRecord))),
          onSnapError('orders')
        ),
        onSnapshot(
          query(collection(db, 'customers'), limit(250)),
          (snap) => setCustomers(sortByCreatedDesc(snap.docs.map((d) => d.data() as CustomerRecord))),
          onSnapError('customers')
        ),
        onSnapshot(
          query(collection(db, 'transactions'), limit(250)),
          (snap) => setTransactions(sortByCreatedDesc(snap.docs.map((d) => d.data() as TransactionRecord))),
          onSnapError('transactions')
        ),
        onSnapshot(
          query(collection(db, 'users'), limit(200)),
          (snap) => setUsersList(sortByCreatedDesc(snap.docs.map((d) => d.data() as UserProfile))),
          onSnapError('users')
        ),
        onSnapshot(
          query(collection(db, 'staffDirectory'), limit(100)),
          (snap) => setStaffList(snap.docs.map((d) => d.data() as StaffDirectoryEntry)),
          onSnapError('staffDirectory')
        ),
        onSnapshot(
          query(collection(db, 'staffInvites'), limit(100)),
          (snap) => setStaffInvites(sortByCreatedDesc(snap.docs.map((d) => d.data() as StaffInviteRecord))),
          onSnapError('staffInvites')
        ),
        onSnapshot(
          query(collection(db, 'auditLogs'), limit(150)),
          (snap) => setAuditLogs(sortByCreatedDesc(snap.docs.map((d) => d.data() as AuditLogRecord))),
          onSnapError('auditLogs')
        ),
        onSnapshot(
          query(collection(db, 'courierLocations'), limit(100)),
          (snap) => setCourierLocations(snap.docs.map((d) => d.data() as CourierLocationRecord)),
          (err) => {
            console.error(err);
          }
        )
      );
    } else if (role === 'sales') {
      cleanups.push(
        onSnapshot(
          query(collection(db, 'orders'), where('salesId', 'in', [uid, 'unassigned']), limit(150)),
          (snap) => setOrders(sortByCreatedDesc(snap.docs.map((d) => d.data() as OrderRecord))),
          onSnapError('orders')
        ),
        onSnapshot(
          query(collection(db, 'customers'), limit(250)),
          (snap) => setCustomers(sortByCreatedDesc(snap.docs.map((d) => d.data() as CustomerRecord))),
          onSnapError('customers')
        ),
        onSnapshot(
          query(collection(db, 'staffDirectory'), limit(100)),
          (snap) => setStaffList(snap.docs.map((d) => d.data() as StaffDirectoryEntry)),
          onSnapError('staffDirectory')
        ),
        onSnapshot(
          query(
            collection(db, 'staffInvites'),
            where('role', '==', 'pembeli'),
            where('invitedBy', '==', uid),
            limit(100)
          ),
          (snap) => setStaffInvites(sortByCreatedDesc(snap.docs.map((d) => d.data() as StaffInviteRecord))),
          onSnapError('staffInvites')
        )
      );
    } else if (role === 'pengirim') {
      cleanups.push(
        onSnapshot(
          query(collection(db, 'orders'), where('senderId', '==', uid), limit(100)),
          (snap) => setOrders(sortByCreatedDesc(snap.docs.map((d) => d.data() as OrderRecord))),
          onSnapError('orders')
        )
      );
    } else if (role === 'pembeli') {
      cleanups.push(
        onSnapshot(
          query(collection(db, 'orders'), where('buyerUid', '==', uid), limit(100)),
          (snap) => setOrders(sortByCreatedDesc(snap.docs.map((d) => d.data() as OrderRecord))),
          onSnapError('orders')
        ),
        onSnapshot(
          query(collection(db, 'transactions'), where('buyerUid', '==', uid), limit(100)),
          (snap) => setTransactions(sortByCreatedDesc(snap.docs.map((d) => d.data() as TransactionRecord))),
          onSnapError('transactions')
        ),
        onSnapshot(
          query(collection(db, 'customers'), where('linkedUid', '==', uid), limit(5)),
          (snap) => setCustomers(snap.docs.map((d) => d.data() as CustomerRecord)),
          onSnapError('customers')
        )
      );
    } else if (role === 'investor') {
      cleanups.push(
        onSnapshot(
          query(collection(db, 'orders'), limit(250)),
          (snap) => setOrders(sortByCreatedDesc(snap.docs.map((d) => d.data() as OrderRecord))),
          onSnapError('orders')
        )
      );
    }

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, [authReady, uid, role, isActive]);

  const myBuyerCustomer = useMemo(() => {
    if (!profile || profile.role !== 'pembeli') return null;
    if (profile.customerId) {
      return customers.find((c) => c.id === profile.customerId) || null;
    }
    return customers.find((c) => c.linkedUid === profile.uid) || null;
  }, [profile, customers]);

  const handleLogin = async (emailHint?: string) => {
    setAuthLoading(true);
    setAuthError(null);
    setUnregisteredEmail(null);
    try {
      await signInWithGoogle(emailHint);
    } catch (err) {
      setAuthError(extractFriendlyError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
      notify('Anda telah keluar dari sistem.', 'info');
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="w-7 h-7 animate-spin text-slate-900" />
        <p className="text-sm font-medium">Memverifikasi sesi keamanan...</p>
      </div>
    );
  }

  if (!profile) {
    return (
      <LoginView
        loading={authLoading}
        error={authError}
        unregisteredEmail={unregisteredEmail}
        supportPhone={publicContact?.supportPhone}
        onLogin={handleLogin}
      />
    );
  }

  if (!profile.active) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Akun Dinonaktifkan</h1>
          <p className="text-sm text-slate-600 mt-2 mb-6">
            Akses untuk akun {profile.email} sedang dinonaktifkan. Hubungi Admin untuk informasi lebih lanjut.
          </p>
          <button
            onClick={handleSignOut}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
          >
            Keluar
          </button>
        </div>
      </div>
    );
  }

  const mapsQuotaBanner = mapsQuotaExceeded ? (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  if (profile.role === 'admin') {
    return (
      <>
        {mapsQuotaBanner}
        <AdminDashboard
          user={profile}
          orders={orders}
          customers={customers}
          transactions={transactions}
          banks={banks}
          usersList={usersList}
          staffList={staffList}
          staffInvites={staffInvites}
          auditLogs={auditLogs}
          courierLocations={courierLocations}
          settings={settings}
          onSignOut={handleSignOut}
        />
      </>
    );
  }

  // Non-admin clean Top Bar Shell (Sales / Pembeli / Pengirim)
  return (
    <div className="min-h-dvh bg-slate-50 flex flex-col">
      {mapsQuotaBanner}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <BrandLogo variant="header" />

          <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap shrink-0">
            <span className="font-semibold text-slate-800">{profile.name}</span>
            <span aria-hidden="true">·</span>
            <span>{ROLE_LABEL[profile.role]}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {dataError && (
          <div className="mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {dataError}
          </div>
        )}

        {profile.role === 'sales' && (
          <SalesView
            user={profile}
            orders={orders}
            customers={customers}
            staffList={staffList}
            buyerInvites={staffInvites}
            settings={settings}
          />
        )}

        {profile.role === 'pembeli' && (
          <BuyerView
            user={profile}
            customer={myBuyerCustomer}
            banks={banks}
            orders={orders}
            transactions={transactions}
            settings={settings}
            businessName={settings?.businessName}
            supportPhone={settings?.supportPhone}
            onProfileUpdated={(name, phone) => setProfile((prev) => (prev ? { ...prev, name, phone } : prev))}
          />
        )}

        {profile.role === 'pengirim' && (
          <SenderView
            user={profile}
            orders={orders}
            businessName={settings?.businessName}
            supportPhone={settings?.supportPhone}
          />
        )}

        {profile.role === 'investor' && (
          <InvestorView
            user={profile}
            orders={orders}
            settings={settings}
            supportPhone={settings?.supportPhone}
          />
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AppShell />
        <OfflineIndicator />
      </ToastProvider>
    </ErrorBoundary>
  );
}
