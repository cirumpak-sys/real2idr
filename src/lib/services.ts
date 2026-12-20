import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { createAuthUserAsAdmin, db, handleFirestoreError, OperationType } from '../firebase';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  LIMITS,
  ORDER_TRANSITIONS,
  type AuditCategory,
  type BankAccount,
  type BankSplitEntry,
  type ChatChannel,
  type CurrencyCode,
  type CustomerRecord,
  type GlobalSettings,
  type OrderRecord,
  type OrderStatus,
  type ProofRecord,
  type PublicContact,
  type StaffDirectoryEntry,
  type StaffInviteRecord,
  type TermDepositStatus,
  type TransactionRecord,
  type TransferStatus,
  type TxDirection,
  type TxMethod,
  type UserProfile,
  type UserRole,
} from '../types';
import {
  computeEquivalent,
  isValidNormalizedPhone,
  makeId,
  normalizePhone,
  todayStr,
} from './format';

function clip(val: string | undefined | null, max: number): string {
  return String(val || '').trim().slice(0, max);
}

export async function writeAudit(
  actor: UserProfile,
  category: AuditCategory,
  action: string,
  details: string,
  entityId?: string | null
): Promise<void> {
  const id = makeId('LOG');
  const payload = {
    id,
    action: clip(action, 80),
    category,
    details: clip(details, 500),
    entityId: entityId ? clip(entityId, 80) : null,
    byUid: actor.uid,
    byName: clip(actor.name, LIMITS.NAME_MAX),
    byRole: actor.role,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'auditLogs', id), payload);
  } catch {
    // Non-blocking fallback so a transient audit log failure never corrupts a committed transaction
  }
}

export function isValidEmailFormat(email: string): boolean {
  return /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(email.trim().toLowerCase());
}

async function fetchActiveInviteForEmail(email: string): Promise<StaffInviteRecord | null> {
  const emailLower = email.trim().toLowerCase();
  if (!isValidEmailFormat(emailLower)) return null;
  try {
    const inviteSnap = await getDoc(doc(db, 'staffInvites', emailLower));
    if (!inviteSnap.exists()) return null;
    const data = inviteSnap.data() as StaffInviteRecord;
    if (
      data.active &&
      (data.role === 'admin' ||
        data.role === 'sales' ||
        data.role === 'pengirim' ||
        data.role === 'pembeli' ||
        data.role === 'investor')
    ) {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchPublicContact(): Promise<PublicContact | null> {
  try {
    const snap = await getDoc(doc(db, 'publicConfig', 'contact'));
    if (!snap.exists()) return null;
    return snap.data() as PublicContact;
  } catch {
    return null;
  }
}

const PENDING_BUYER_KEY_PREFIX = 'hamra_pending_buyer_';

export function savePendingBuyerSignup(uid: string, name: string, phone: string): void {
  try {
    window.localStorage.setItem(
      `${PENDING_BUYER_KEY_PREFIX}${uid}`,
      JSON.stringify({ name: clip(name, LIMITS.NAME_MAX), phone: normalizePhone(phone) })
    );
  } catch {
    // Ignore storage errors (e.g. private browsing)
  }
}

export function consumePendingBuyerSignup(uid: string): { name: string; phone: string } | null {
  try {
    const key = `${PENDING_BUYER_KEY_PREFIX}${uid}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    window.localStorage.removeItem(key);
    const parsed = JSON.parse(raw) as { name?: string; phone?: string };
    if (!parsed?.name && !parsed?.phone) return null;
    return {
      name: clip(parsed.name || '', LIMITS.NAME_MAX),
      phone: normalizePhone(parsed.phone || ''),
    };
  } catch {
    return null;
  }
}

export async function ensureUserProfile(authUser: User): Promise<UserProfile> {
  const userRef = doc(db, 'users', authUser.uid);
  const emailRaw = clip(authUser.email || '', 200);
  const emailLower = emailRaw.toLowerCase();
  const isBootstrap = authUser.emailVerified && emailRaw === BOOTSTRAP_ADMIN_EMAIL;

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (firstErr) {
    const msg = firstErr instanceof Error ? firstErr.message.toLowerCase() : String(firstErr).toLowerCase();
    if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('network')) {
      await new Promise((r) => setTimeout(r, 1200));
      try {
        snap = await getDoc(userRef);
      } catch (retryErr) {
        handleFirestoreError(retryErr, OperationType.GET, `users/${authUser.uid}`);
      }
    } else {
      handleFirestoreError(firstErr, OperationType.GET, `users/${authUser.uid}`);
    }
  }

  if (snap.exists()) {
    try {
      let existing = snap.data() as UserProfile;
      // Ensure bootstrap admin always has admin marker & staff directory entry
      if (isBootstrap && existing.role === 'admin') {
        const adminRef = doc(db, 'admins', authUser.uid);
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            uid: authUser.uid,
            email: emailRaw || BOOTSTRAP_ADMIN_EMAIL,
            grantedAt: serverTimestamp(),
            grantedBy: authUser.uid,
          });
        }
        const staffRef = doc(db, 'staffDirectory', authUser.uid);
        const staffSnap = await getDoc(staffRef);
        if (!staffSnap.exists()) {
          await setDoc(staffRef, {
            uid: authUser.uid,
            name: existing.name,
            role: 'admin',
            phone: existing.phone || '',
            active: true,
            updatedAt: serverTimestamp(),
          });
        }
      } else if (authUser.emailVerified && existing.active) {
        const invite = await fetchActiveInviteForEmail(emailLower);
        if (invite && invite.role === 'admin' && existing.role !== 'admin') {
          const nextName = clip(invite.name || existing.name, LIMITS.NAME_MAX);
          const nextPhone = invite.phone ? normalizePhone(invite.phone) : existing.phone || '';
          const batch = writeBatch(db);
          batch.update(userRef, {
            role: 'admin',
            name: nextName,
            phone: nextPhone,
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'admins', authUser.uid), {
            uid: authUser.uid,
            email: emailRaw,
            grantedAt: serverTimestamp(),
            grantedBy: authUser.uid,
          });
          batch.set(doc(db, 'staffDirectory', authUser.uid), {
            uid: authUser.uid,
            name: nextName,
            role: 'admin',
            phone: nextPhone,
            active: true,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
          const refreshed = await getDoc(userRef);
          existing = refreshed.data() as UserProfile;
          await writeAudit(
            existing,
            'auth',
            'Aktivasi Admin Otomatis',
            `${existing.name} (${existing.email}) otomatis diaktifkan sebagai Admin.`,
            existing.uid
          );
        } else if (invite && existing.role === 'pembeli' && (invite.role === 'sales' || invite.role === 'pengirim')) {
          const nextName = clip(invite.name || existing.name, LIMITS.NAME_MAX);
          const nextPhone = invite.phone ? normalizePhone(invite.phone) : existing.phone || '';
          const batch = writeBatch(db);
          batch.update(userRef, {
            role: invite.role,
            name: nextName,
            phone: nextPhone,
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'staffDirectory', authUser.uid), {
            uid: authUser.uid,
            name: nextName,
            role: invite.role,
            phone: nextPhone,
            active: true,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
          const refreshed = await getDoc(userRef);
          existing = refreshed.data() as UserProfile;
          await writeAudit(
            existing,
            'auth',
            'Aktivasi Staf Otomatis',
            `${existing.name} (${existing.email}) otomatis diaktifkan sebagai ${invite.role === 'sales' ? 'PIC / Agen' : 'Pengirim'}.`,
            existing.uid
          );
        } else if (invite && existing.role === 'pembeli' && invite.role === 'investor') {
          const nextName = clip(invite.name || existing.name, LIMITS.NAME_MAX);
          const nextPhone = invite.phone ? normalizePhone(invite.phone) : existing.phone || '';
          const invCap = typeof invite.investorCapitalIdr === 'number' ? invite.investorCapitalIdr : null;
          const invShare = typeof invite.investorSharePercent === 'number' ? invite.investorSharePercent : null;
          const batch = writeBatch(db);
          batch.update(userRef, {
            role: 'investor',
            name: nextName,
            phone: nextPhone,
            investorCapitalIdr: invCap,
            investorSharePercent: invShare,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
          const refreshed = await getDoc(userRef);
          existing = refreshed.data() as UserProfile;
          await writeAudit(
            existing,
            'auth',
            'Aktivasi Investor Otomatis',
            `${existing.name} (${existing.email}) otomatis diaktifkan sebagai Investor.`,
            existing.uid
          );
        } else if (
          invite &&
          existing.role === 'pembeli' &&
          invite.role === 'pembeli' &&
          invite.customerId &&
          !existing.customerId
        ) {
          try {
            const custRef = doc(db, 'customers', invite.customerId);
            const custSnap = await getDoc(custRef);
            if (custSnap.exists() && !(custSnap.data() as CustomerRecord).linkedUid) {
              const batch = writeBatch(db);
              batch.update(userRef, {
                customerId: invite.customerId,
                phone: invite.phone ? normalizePhone(invite.phone) : existing.phone || invite.customerId,
                updatedAt: serverTimestamp(),
              });
              batch.update(custRef, {
                linkedUid: authUser.uid,
                updatedAt: serverTimestamp(),
              });
              await batch.commit();
              const refreshed = await getDoc(userRef);
              existing = refreshed.data() as UserProfile;
            }
          } catch {
            // Non-blocking: Admin can link manually if customer was already linked elsewhere
          }
        }
      }
      return existing;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${authUser.uid}`);
    }
  }

  // Check pre-registered staff/investor/admin/buyer invite; otherwise verified new emails self-register as 'pembeli'
  const invite = !isBootstrap && authUser.emailVerified ? await fetchActiveInviteForEmail(emailLower) : null;
  const pendingBuyer = consumePendingBuyerSignup(authUser.uid);

  try {
    const displayName = clip(
      invite?.name || pendingBuyer?.name || authUser.displayName || emailRaw.split('@')[0] || 'Pembeli Baru',
      LIMITS.NAME_MAX
    );
    const photoURL = authUser.photoURL ? clip(authUser.photoURL, 500) : null;
    const role: UserRole = isBootstrap ? 'admin' : invite ? invite.role : 'pembeli';
    const phone = invite?.phone ? normalizePhone(invite.phone) : pendingBuyer?.phone || '';

    let linkedCustomerId: string | null = null;
    if (invite && invite.role === 'pembeli' && invite.customerId) {
      try {
        const custSnap = await getDoc(doc(db, 'customers', invite.customerId));
        if (custSnap.exists() && !(custSnap.data() as CustomerRecord).linkedUid) {
          linkedCustomerId = invite.customerId;
        }
      } catch {
        linkedCustomerId = null;
      }
    }

    const newProfile: Record<string, unknown> = {
      uid: authUser.uid,
      name: displayName,
      email: emailRaw,
      phone,
      role,
      customerId: role === 'pembeli' ? linkedCustomerId : null,
      ...(role === 'investor'
        ? {
            investorCapitalIdr:
              typeof invite?.investorCapitalIdr === 'number' ? invite.investorCapitalIdr : null,
            investorSharePercent:
              typeof invite?.investorSharePercent === 'number' ? invite.investorSharePercent : null,
          }
        : {}),
      active: true,
      photoURL,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.set(userRef, newProfile);
    if (isBootstrap || role === 'admin') {
      batch.set(doc(db, 'admins', authUser.uid), {
        uid: authUser.uid,
        email: emailRaw,
        grantedAt: serverTimestamp(),
        grantedBy: authUser.uid,
      });
      batch.set(doc(db, 'staffDirectory', authUser.uid), {
        uid: authUser.uid,
        name: displayName,
        role: 'admin',
        phone,
        active: true,
        updatedAt: serverTimestamp(),
      });
    } else if (invite && (invite.role === 'sales' || invite.role === 'pengirim')) {
      batch.set(doc(db, 'staffDirectory', authUser.uid), {
        uid: authUser.uid,
        name: displayName,
        role: invite.role,
        phone,
        active: true,
        updatedAt: serverTimestamp(),
      });
    } else if (linkedCustomerId) {
      batch.update(doc(db, 'customers', linkedCustomerId), {
        linkedUid: authUser.uid,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    const freshSnap = await getDoc(userRef);
    let profile = freshSnap.data() as UserProfile;

    // Auto-create/link buyer customer profile if they registered via Email/Password form with WhatsApp number
    if (
      role === 'pembeli' &&
      !linkedCustomerId &&
      pendingBuyer?.phone &&
      isValidNormalizedPhone(pendingBuyer.phone)
    ) {
      try {
        const custId = await selfLinkBuyerProfile(profile, displayName, pendingBuyer.phone);
        profile = { ...profile, customerId: custId, phone: custId };
      } catch {
        // Non-blocking: buyer can finish linking on the BuyerView activation card
      }
    }

    await writeAudit(
      profile,
      'auth',
      role === 'pembeli' ? (invite ? 'Aktivasi Akun Pembeli' : 'Pendaftaran Pembeli Baru') : 'Aktivasi Akun Staf',
      `${profile.name} (${profile.email}) ${invite ? 'masuk pertama kali' : 'mendaftar mandiri'} sebagai ${role === 'sales' ? 'PIC / Agen' : role}.`,
      profile.uid
    );
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${authUser.uid}`);
  }
}

export async function updateOwnContactPhone(user: UserProfile, name: string, rawPhone: string): Promise<void> {
  const cleanName = clip(name, LIMITS.NAME_MAX);
  const phone = normalizePhone(rawPhone);
  if (!cleanName) throw new Error('Nama lengkap wajib diisi.');
  if (rawPhone.trim() && !isValidNormalizedPhone(phone)) {
    throw new Error('Nomor WhatsApp tidak valid (minimal 8 digit).');
  }
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      name: cleanName,
      phone,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
  }
}

export async function seedInitialConfig(admin: UserProfile): Promise<void> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat melakukan inisialisasi.');
  const settingsRef = doc(db, 'settings', 'global');
  const starterBanks = [
    { id: 'BANK-BCA', bankName: 'BCA', bankAccount: '1234567890', bankHolder: 'HAMRA EXCHANGE' },
    { id: 'BANK-BRI', bankName: 'BRI', bankAccount: '9876543210', bankHolder: 'HAMRA EXCHANGE' },
    { id: 'BANK-BSI', bankName: 'BSI', bankAccount: '5555666677', bankHolder: 'HAMRA EXCHANGE' },
  ];
  try {
    const batch = writeBatch(db);
    const sSnap = await getDoc(settingsRef);
    if (!sSnap.exists()) {
      batch.set(settingsRef, {
        commissionEnabled: false,
        commissionRate: 1,
        defaultKurs: 4865,
        businessName: 'Hamra Exchange',
        supportPhone: '',
        cashSarBalance: 0,
        cashIdrBalance: 0,
        cashSarUpdatedAt: null,
        cashSarUpdatedBy: null,
        updatedBy: admin.uid,
        updatedAt: serverTimestamp(),
      });
    }
    const pubContactRef = doc(db, 'publicConfig', 'contact');
    const pubSnap = await getDoc(pubContactRef);
    if (!pubSnap.exists()) {
      batch.set(pubContactRef, {
        businessName: 'Hamra Exchange',
        supportPhone: '',
        updatedAt: serverTimestamp(),
      });
    }
    for (const b of starterBanks) {
      const bRef = doc(db, 'banks', b.id);
      const bSnap = await getDoc(bRef);
      if (!bSnap.exists()) {
        batch.set(bRef, {
          ...b,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
    await writeAudit(admin, 'settings', 'Inisialisasi Sistem', 'Membuat pengaturan kurs, komisi, dan contoh rekening bank.');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/global');
  }
}

export interface CreateOrderInput {
  date: string;
  customerName: string;
  buyerPhone: string;
  buyerEmail?: string;
  nominal: number;
  currency: CurrencyCode;
  kurs: number;
  costKurs?: number | null;
  tujuan: string;
  reservasi: string;
  ongkir: string;
  statusTransfer: TransferStatus;
  keterangan: string;
  salesId?: string;
  senderId?: string;
  deductBalance?: boolean;
  autoNotes?: string;
  isTermDeposit?: boolean;
  termDepositAmountIdr?: number;
  termDepositDueDate?: string | null;
  termDepositNote?: string | null;
  termDepositStatus?: TermDepositStatus;
}

export interface CreateOrderResult {
  orderId: string;
  customerId: string;
  customerAutoCreated: boolean;
  buyerInviteCreated: boolean;
  paidFromBalanceIdr: number;
}

/**
 * Atomically creates an order and AUTO-REGISTERS the buyer in `customers/{phone}`
 * on their first purchase (available to both Admin and PIC / Agen).
 * Optionally registers the buyer's Google email in `staffInvites` so they can sign in.
 * If Admin enables `deductBalance`, atomically verifies balance and creates an order_payment debit.
 */
export async function createOrderWithAutoCustomer(
  actor: UserProfile,
  input: CreateOrderInput,
  staffList: StaffDirectoryEntry[]
): Promise<CreateOrderResult> {
  if (actor.role !== 'admin' && actor.role !== 'sales') {
    throw new Error('Hanya Admin atau PIC / Agen yang dapat membuat pesanan.');
  }

  const customerName = clip(input.customerName, LIMITS.NAME_MAX);
  const buyerPhone = normalizePhone(input.buyerPhone);
  const buyerEmailRaw = (input.buyerEmail || '').trim().toLowerCase();
  if (buyerEmailRaw && !isValidEmailFormat(buyerEmailRaw)) {
    throw new Error('Format email pembeli tidak valid (contoh: nama@gmail.com).');
  }
  const nominal = Number(input.nominal);
  const kurs = Number(input.kurs);
  const date = clip(input.date || todayStr(), 40);
  const safeDate = date.length >= 3 ? date : todayStr();

  if (!customerName) throw new Error('Nama pembeli wajib diisi.');
  if (!isValidNormalizedPhone(buyerPhone)) {
    throw new Error('No. WhatsApp pembeli wajib valid (8-18 digit angka, contoh: 081234567890).');
  }
  if (!Number.isFinite(nominal) || nominal <= 0 || nominal > LIMITS.MAX_AMOUNT_IDR) {
    throw new Error('Nominal pesanan harus lebih dari 0.');
  }
  if (!Number.isFinite(kurs) || kurs < LIMITS.MIN_KURS || kurs > LIMITS.MAX_KURS) {
    throw new Error(`Kurs harus antara ${LIMITS.MIN_KURS} dan ${LIMITS.MAX_KURS}.`);
  }

  const { idr: equivalentIdr, sar: equivalentSar } = computeEquivalent(nominal, input.currency, kurs);
  if (
    equivalentIdr <= 0 ||
    equivalentIdr > LIMITS.MAX_AMOUNT_IDR ||
    equivalentSar <= 0 ||
    equivalentSar > 50_000_000
  ) {
    throw new Error('Kalkulasi nilai tukar di luar batas sistem.');
  }

  let salesId = clip(actor.uid, 128);
  let salesName = clip(actor.name || 'Admin', LIMITS.NAME_MAX);
  let salesPhone = clip(actor.phone || '', 20);
  if (actor.role === 'admin' && input.salesId) {
    const foundSales = staffList.find((s) => s.uid === input.salesId && (s.role === 'sales' || s.role === 'admin'));
    if (foundSales) {
      salesId = clip(foundSales.uid, 128);
      salesName = clip(foundSales.name || 'PIC / Agen', LIMITS.NAME_MAX);
      salesPhone = clip(foundSales.phone || '', 20);
    }
  }

  let senderId: string | null = null;
  let senderName: string | null = null;
  let senderPhone = '';
  if ((actor.role === 'admin' || actor.role === 'sales') && input.senderId) {
    const foundSender = staffList.find((s) => s.uid === input.senderId && s.role === 'pengirim' && s.active);
    if (foundSender) {
      senderId = clip(foundSender.uid, 128);
      senderName = clip(foundSender.name || 'Pengirim', LIMITS.NAME_MAX);
      senderPhone = clip(foundSender.phone || '', 20);
    }
  }

  const orderId = makeId('ORD');
  const txId = makeId('TX');
  const customerRef = doc(db, 'customers', buyerPhone);
  const orderRef = doc(db, 'orders', orderId);

  const shouldDeduct = actor.role === 'admin' && Boolean(input.deductBalance);
  let failingPath = `orders/${orderId}`;

  try {
    const result = await runTransaction(db, async (trx) => {
      failingPath = `customers/${buyerPhone}`;
      const custSnap = await trx.get(customerRef);
      let customerAutoCreated = false;
      let buyerUid: string | null = null;
      let paidFromBalanceIdr = 0;

      if (!custSnap.exists()) {
        if (shouldDeduct) {
          throw new Error('Pembeli baru belum memiliki saldo. Nonaktifkan opsi potong saldo terlebih dahulu.');
        }
        customerAutoCreated = true;
        trx.set(customerRef, {
          id: buyerPhone,
          name: customerName,
          phone: buyerPhone,
          email: buyerEmailRaw || null,
          linkedUid: null,
          assignedSalesId: salesId,
          assignedSalesName: salesName,
          balanceIdr: 0,
          totalOrders: 1,
          totalVolumeIdr: equivalentIdr,
          firstOrderId: orderId,
          autoRegistered: true,
          notes: clip(input.autoNotes || 'Terdaftar otomatis pada pembelian pertama.', 500),
          active: true,
          createdBy: actor.uid,
          lastOrderAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const custData = custSnap.data() as CustomerRecord;
        buyerUid = custData.linkedUid || null;

        if (shouldDeduct) {
          const currentBalance = Number(custData.balanceIdr || 0);
          if (currentBalance < equivalentIdr) {
            throw new Error(
              `Saldo pembeli tidak mencukupi (Saldo: Rp ${currentBalance.toLocaleString('id-ID')}, Dibutuhkan: Rp ${equivalentIdr.toLocaleString('id-ID')}).`
            );
          }
          paidFromBalanceIdr = equivalentIdr;
          trx.update(customerRef, {
            name: customerName,
            ...(buyerEmailRaw ? { email: buyerEmailRaw } : {}),
            balanceIdr: currentBalance - equivalentIdr,
            totalOrders: Number(custData.totalOrders || 0) + 1,
            totalVolumeIdr: Number(custData.totalVolumeIdr || 0) + equivalentIdr,
            lastOrderAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          trx.set(doc(db, 'transactions', txId), {
            id: txId,
            customerId: buyerPhone,
            buyerUid,
            userName: customerName,
            type: 'order_payment',
            direction: 'debit',
            amount: equivalentIdr,
            method: 'saldo',
            status: 'approved',
            note: `Pembayaran otomatis order ${orderId}`,
            rejectReason: null,
            orderId,
            proofId: null,
            bankId: null,
            bankSnapshot: null,
            idempotencyKey: `ORDPAY-${orderId}`,
            createdBy: actor.uid,
            reviewedBy: actor.uid,
            reviewedAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          trx.update(customerRef, {
            name: customerName,
            ...(buyerEmailRaw ? { email: buyerEmailRaw } : {}),
            totalOrders: Math.max(0, Number(custData.totalOrders || 0)) + 1,
            totalVolumeIdr: Math.max(0, Number(custData.totalVolumeIdr || 0)) + equivalentIdr,
            lastOrderAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      failingPath = `orders/${orderId}`;
      trx.set(orderRef, {
        id: orderId,
        date: safeDate,
        customerId: buyerPhone,
        customerName,
        buyerUid,
        buyerPhone,
        nominal,
        currency: input.currency,
        kurs,
        costKurs:
          typeof input.costKurs === 'number' &&
          Number.isFinite(input.costKurs) &&
          input.costKurs >= LIMITS.MIN_KURS &&
          input.costKurs <= LIMITS.MAX_KURS
            ? input.costKurs
            : null,
        equivalentIdr,
        equivalentSar,
        tujuan: clip(input.tujuan, LIMITS.TUJUAN_MAX),
        reservasi: clip(input.reservasi, LIMITS.RESERVASI_MAX),
        ongkir: clip(input.ongkir, LIMITS.ONGKIR_MAX),
        statusTransfer: input.statusTransfer,
        paymentStatus: paidFromBalanceIdr > 0 ? 'paid_balance' : 'unpaid',
        paidFromBalanceIdr,
        salesId,
        salesName,
        salesPhone,
        senderId,
        senderName,
        senderPhone,
        keterangan: clip(input.keterangan, LIMITS.KETERANGAN_MAX),
        status: senderId ? 'processing' : 'pending',
        hasSenderProof: false,
        senderProofId: null,
        senderProofAt: null,
        createdBy: actor.uid,
        createdByRole: actor.role,
        isTermDeposit: Boolean(input.isTermDeposit),
        termDepositAmountIdr: input.isTermDeposit
          ? Math.min(LIMITS.MAX_AMOUNT_IDR, Math.max(0, Math.round(Number(input.termDepositAmountIdr || 0))))
          : 0,
        termDepositDueDate: input.isTermDeposit && input.termDepositDueDate ? clip(input.termDepositDueDate, 20) : null,
        termDepositNote: input.isTermDeposit && input.termDepositNote ? clip(input.termDepositNote, 300) : null,
        termDepositStatus: input.isTermDeposit ? (input.termDepositStatus || 'active') : 'none',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return { orderId, customerId: buyerPhone, customerAutoCreated, paidFromBalanceIdr };
    });

    let buyerInviteCreated = false;
    if (buyerEmailRaw && buyerEmailRaw !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
      try {
        await setDoc(doc(db, 'staffInvites', buyerEmailRaw), {
          email: buyerEmailRaw,
          name: customerName,
          phone: buyerPhone,
          role: 'pembeli',
          customerId: buyerPhone,
          active: true,
          invitedBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        buyerInviteCreated = true;
      } catch {
        // Non-blocking if email is already registered under Admin or another PIC / Agen
      }
    }

    if (result.customerAutoCreated) {
      await writeAudit(
        actor,
        'customer',
        'Auto-Tambah Pembeli',
        `${customerName} (${buyerPhone}) otomatis terdaftar saat pembelian pertama ${result.orderId}.`,
        buyerPhone
      );
    }
    await writeAudit(
      actor,
      'order',
      'Buat Pesanan',
      `${result.orderId} · ${customerName} · ${nominal.toLocaleString('id-ID')} ${input.currency}${result.paidFromBalanceIdr > 0 ? ' (Lunas Saldo)' : ''}`,
      result.orderId
    );
    return { ...result, buyerInviteCreated };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, failingPath);
  }
}

export interface AssignPaymentBanksInput {
  splits: { bank: BankAccount; amount: number }[];
  note?: string;
  moveToProcessing?: boolean;
}

/**
 * Allows Admin to assign 1–5 active company bank accounts (with split IDR amounts to avoid transfer limits)
 * to a buyer's order, optionally transitioning the order from `pending` to `processing` in the same step.
 */
export async function assignOrderPaymentBanks(
  admin: UserProfile,
  order: OrderRecord,
  input: AssignPaymentBanksInput
): Promise<void> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat menetapkan rekening pembayaran.');
  if (order.status === 'completed' || order.status === 'cancelled') {
    throw new Error('Tidak dapat mengubah rekening pembayaran pada pesanan yang sudah selesai atau dibatalkan.');
  }
  if (
    order.paymentStatus === 'verified' ||
    order.paymentStatus === 'paid_balance' ||
    order.paymentStatus === 'refunded' ||
    Math.max(0, Number(order.verifiedPaidIdr || 0)) >= Number(order.equivalentIdr || 0)
  ) {
    throw new Error('Pesanan ini sudah lunas / terverifikasi atau sudah direfund.');
  }
  if (!input.splits.length || input.splits.length > 5) {
    throw new Error('Pilih antara 1 hingga 5 rekening pembayaran.');
  }

  const seen = new Set<string>();
  const assignedPaymentBanks: BankSplitEntry[] = [];
  let totalAllocated = 0;

  for (const s of input.splits) {
    if (!s.bank.active) {
      throw new Error(`Rekening ${s.bank.bankName} (${s.bank.bankAccount}) sedang nonaktif.`);
    }
    if (seen.has(s.bank.id)) {
      throw new Error(`Rekening ${s.bank.bankName} dipilih lebih dari sekali.`);
    }
    seen.add(s.bank.id);
    const amt = Math.round(Number(s.amount));
    if (!Number.isFinite(amt) || amt <= 0 || amt > LIMITS.MAX_AMOUNT_IDR) {
      throw new Error(`Nominal untuk ${s.bank.bankName} harus lebih dari Rp 0.`);
    }
    totalAllocated += amt;
    assignedPaymentBanks.push({
      bankId: s.bank.id,
      bankName: clip(s.bank.bankName, LIMITS.BANK_NAME_MAX),
      bankAccount: clip(s.bank.bankAccount, LIMITS.BANK_ACCOUNT_MAX),
      bankHolder: clip(s.bank.bankHolder, LIMITS.BANK_HOLDER_MAX),
      amount: amt,
      proofId: null,
    });
  }

  if (totalAllocated <= 0 || totalAllocated > LIMITS.MAX_AMOUNT_IDR) {
    throw new Error('Total alokasi nominal rekening tidak valid.');
  }

  const nextStatus: OrderStatus =
    input.moveToProcessing && order.status === 'pending' ? 'processing' : order.status;
  const cleanNote = clip(input.note || '', 400);
  const nextStatusTransfer: TransferStatus =
    order.statusTransfer === 'lunas'
      ? 'lunas'
      : assignedPaymentBanks.length > 1
        ? 'mix'
        : order.statusTransfer;

  try {
    await updateDoc(doc(db, 'orders', order.id), {
      assignedPaymentBanks,
      paymentInstructionNote: cleanNote || null,
      status: nextStatus,
      statusTransfer: nextStatusTransfer,
      updatedAt: serverTimestamp(),
    });
    const summary = assignedPaymentBanks
      .map((b) => `${b.bankName} ${b.bankAccount} (Rp ${b.amount.toLocaleString('id-ID')})`)
      .join(' + ');
    await writeAudit(
      admin,
      'payment',
      'Berikan Rekening Pembayaran',
      `${order.id} · ${assignedPaymentBanks.length} rekening: ${summary}${nextStatus !== order.status ? ` (Status → ${nextStatus})` : ''}.`,
      order.id
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function assignOrderSender(
  admin: UserProfile,
  order: OrderRecord,
  sender: StaffDirectoryEntry
): Promise<void> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat menugaskan pengirim.');
  if (order.status === 'completed' || order.status === 'cancelled') {
    throw new Error('Pesanan sudah selesai atau dibatalkan.');
  }
  const nextStatus: OrderStatus = order.status === 'pending' ? 'processing' : order.status;
  try {
    await updateDoc(doc(db, 'orders', order.id), {
      senderId: sender.uid,
      senderName: sender.name,
      senderPhone: sender.phone || '',
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await writeAudit(admin, 'order', 'Assign Pengirim', `${order.id} ditugaskan ke ${sender.name}.`, order.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

/**
 * Transitions order status safely; if cancelling a saldo-paid order,
 * atomically refunds the buyer's wallet and logs a refund transaction.
 */
export async function transitionOrderStatus(
  admin: UserProfile,
  orderId: string,
  nextStatus: OrderStatus
): Promise<{ refundedIdr: number }> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat mengubah status pesanan.');
  const orderRef = doc(db, 'orders', orderId);
  const refundTxId = makeId('TX');

  try {
    const refundedIdr = await runTransaction(db, async (trx) => {
      const oSnap = await trx.get(orderRef);
      if (!oSnap.exists()) throw new Error('Pesanan tidak ditemukan.');
      const order = oSnap.data() as OrderRecord;
      if (order.status === nextStatus) return 0;
      const allowed = ORDER_TRANSITIONS[order.status] || [];
      if (!allowed.includes(nextStatus)) {
        throw new Error(`Transisi status dari "${order.status}" ke "${nextStatus}" tidak diizinkan.`);
      }

      let refundAmount = 0;
      let refundSource = '';
      if (nextStatus === 'cancelled') {
        const paidBal =
          order.paymentStatus === 'paid_balance' ? Math.max(0, Number(order.paidFromBalanceIdr || 0)) : 0;
        const verifiedTransfer = Math.max(0, Number(order.verifiedPaidIdr || 0));
        refundAmount = paidBal + verifiedTransfer;
        if (paidBal > 0 && verifiedTransfer > 0) {
          refundSource = 'saldo & transfer terverifikasi';
        } else if (verifiedTransfer > 0) {
          refundSource = 'pembayaran transfer terverifikasi';
        } else if (paidBal > 0) {
          refundSource = 'saldo';
        }
      }

      if (nextStatus === 'cancelled' && refundAmount > 0) {
        const custRef = doc(db, 'customers', order.customerId);
        const custSnap = await trx.get(custRef);
        if (!custSnap.exists()) throw new Error('Data pelanggan tidak ditemukan untuk refund.');
        const cust = custSnap.data() as CustomerRecord;

        trx.update(custRef, {
          balanceIdr: Number(cust.balanceIdr || 0) + refundAmount,
          updatedAt: serverTimestamp(),
        });
        trx.set(doc(db, 'transactions', refundTxId), {
          id: refundTxId,
          customerId: order.customerId,
          buyerUid: order.buyerUid || null,
          userName: order.customerName,
          type: 'refund',
          direction: 'credit',
          amount: refundAmount,
          method: 'saldo',
          status: 'approved',
          note: `Refund otomatis pembatalan order ${order.id} (${refundSource})`,
          rejectReason: null,
          orderId: order.id,
          proofId: null,
          bankId: null,
          bankSnapshot: null,
          idempotencyKey: `REFUND-${order.id}`,
          createdBy: admin.uid,
          reviewedBy: admin.uid,
          reviewedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      trx.update(orderRef, {
        status: nextStatus,
        ...(refundAmount > 0
          ? { paymentStatus: 'refunded', paidFromBalanceIdr: 0, verifiedPaidIdr: 0 }
          : {}),
        updatedAt: serverTimestamp(),
      });
      return refundAmount;
    });

    await writeAudit(
      admin,
      'order',
      'Ubah Status Pesanan',
      `${orderId} → ${nextStatus}${refundedIdr > 0 ? ` (Refund otomatis ke saldo Rp ${refundedIdr.toLocaleString('id-ID')})` : ''}`,
      orderId
    );
    return { refundedIdr };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function updateOrderNotesBySales(
  sales: UserProfile,
  order: OrderRecord,
  fields: { tujuan: string; reservasi: string; ongkir: string; keterangan: string }
): Promise<void> {
  if (
    sales.role !== 'sales' ||
    (order.salesId !== sales.uid && order.salesId !== 'unassigned') ||
    (order.status !== 'pending' && order.status !== 'processing')
  ) {
    throw new Error('Hanya catatan pesanan menunggu / diproses milik Anda yang dapat diubah.');
  }
  try {
    await updateDoc(doc(db, 'orders', order.id), {
      salesId: sales.uid,
      salesName: sales.name,
      salesPhone: sales.phone || '',
      tujuan: clip(fields.tujuan, LIMITS.TUJUAN_MAX),
      reservasi: clip(fields.reservasi, LIMITS.RESERVASI_MAX),
      ongkir: clip(fields.ongkir, LIMITS.ONGKIR_MAX),
      keterangan: clip(fields.keterangan, LIMITS.KETERANGAN_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export interface TermDepositInput {
  isTermDeposit: boolean;
  termDepositAmountIdr: number;
  termDepositDueDate: string;
  termDepositNote: string;
  termDepositStatus: TermDepositStatus;
  statusTransfer?: TransferStatus;
}

/**
 * Allows PIC / Agen (claiming unassigned orders if needed) to assign a Pengirim
 * and transition the order from `pending` to `processing`.
 */
export async function assignSenderAndPrepareBySales(
  sales: UserProfile,
  order: OrderRecord,
  sender: StaffDirectoryEntry
): Promise<void> {
  if (sales.role !== 'sales') {
    throw new Error('Hanya PIC / Agen yang dapat menggunakan aksi ini.');
  }
  if (order.salesId !== sales.uid && order.salesId !== 'unassigned') {
    throw new Error('Pesanan ini sudah ditangani oleh PIC / Agen lain.');
  }
  if (order.status !== 'pending' && order.status !== 'processing') {
    throw new Error('Pengirim hanya dapat dipilih saat pesanan berstatus Menunggu atau Diproses.');
  }
  const nextStatus: OrderStatus = order.status === 'pending' ? 'processing' : order.status;
  try {
    await updateDoc(doc(db, 'orders', order.id), {
      salesId: sales.uid,
      salesName: sales.name,
      salesPhone: sales.phone || '',
      senderId: sender.uid,
      senderName: sender.name,
      senderPhone: sender.phone || '',
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await writeAudit(
      sales,
      'order',
      'Siapkan Pesanan & Pilih Pengirim',
      `${order.id} disiapkan oleh ${sales.name} & ditugaskan ke ${sender.name}.`,
      order.id
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

/**
 * Allows PIC / Agen or Admin to configure or update a Deposit Berjangka agreement on an order.
 */
export async function updateOrderTermDeposit(
  actor: UserProfile,
  order: OrderRecord,
  input: TermDepositInput
): Promise<void> {
  if (actor.role !== 'admin' && actor.role !== 'sales') {
    throw new Error('Hanya Admin atau PIC / Agen yang dapat mengatur Deposit Berjangka.');
  }
  if (actor.role === 'sales') {
    if (order.salesId !== actor.uid && order.salesId !== 'unassigned') {
      throw new Error('Pesanan ini sudah ditangani oleh PIC / Agen lain.');
    }
    if (order.status !== 'pending' && order.status !== 'processing') {
      throw new Error('Kesepakatan Deposit Berjangka hanya dapat diubah sebelum pesanan terkirim.');
    }
  } else if (order.status === 'completed' || order.status === 'cancelled') {
    throw new Error('Pesanan sudah selesai atau dibatalkan.');
  }

  const amountIdr = input.isTermDeposit ? Math.round(Number(input.termDepositAmountIdr || 0)) : 0;
  if (!Number.isFinite(amountIdr) || amountIdr < 0 || amountIdr > LIMITS.MAX_AMOUNT_IDR) {
    throw new Error('Nominal DP / Deposit Berjangka tidak valid.');
  }
  const status: TermDepositStatus = input.isTermDeposit ? input.termDepositStatus || 'active' : 'none';
  const payload: Record<string, unknown> = {
    isTermDeposit: Boolean(input.isTermDeposit),
    termDepositAmountIdr: amountIdr,
    termDepositDueDate: input.isTermDeposit && input.termDepositDueDate ? clip(input.termDepositDueDate, 20) : null,
    termDepositNote: input.isTermDeposit && input.termDepositNote ? clip(input.termDepositNote, 300) : null,
    termDepositStatus: status,
    updatedAt: serverTimestamp(),
  };
  if (input.statusTransfer) {
    payload.statusTransfer = input.statusTransfer;
  }
  if (actor.role === 'sales') {
    payload.salesId = actor.uid;
    payload.salesName = actor.name;
    payload.salesPhone = actor.phone || '';
  }

  try {
    await updateDoc(doc(db, 'orders', order.id), payload);
    await writeAudit(
      actor,
      'order',
      input.isTermDeposit ? 'Atur Deposit Berjangka' : 'Nonaktifkan Deposit Berjangka',
      `${order.id}${input.isTermDeposit ? ` · DP Rp ${amountIdr.toLocaleString('id-ID')}${input.termDepositDueDate ? ` · Jatuh tempo ${input.termDepositDueDate}` : ''}` : ''}`,
      order.id
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

/**
 * Allows an authenticated but unlinked buyer (`role === 'pembeli'`) to self-activate
 * their CRM profile keyed by WhatsApp phone so they can immediately order & deposit.
 */
export async function selfLinkBuyerProfile(
  buyer: UserProfile,
  nameRaw: string,
  phoneRaw: string
): Promise<string> {
  if (buyer.role !== 'pembeli') {
    throw new Error('Fitur ini hanya untuk akun Pembeli.');
  }
  const cleanName = clip(nameRaw || buyer.name, LIMITS.NAME_MAX);
  const phone = normalizePhone(phoneRaw);
  if (!cleanName) throw new Error('Nama lengkap wajib diisi.');
  if (!isValidNormalizedPhone(phone)) {
    throw new Error('Nomor WhatsApp wajib valid (8-18 digit angka, contoh: 081234567890).');
  }

  const custRef = doc(db, 'customers', phone);
  const userRef = doc(db, 'users', buyer.uid);
  const emailLower = buyer.email.trim().toLowerCase();

  try {
    let exists = false;
    try {
      const snap = await getDoc(custRef);
      exists = snap.exists();
      if (exists) {
        const data = snap.data() as CustomerRecord;
        if (data.linkedUid && data.linkedUid !== buyer.uid) {
          throw new Error('Nomor WhatsApp ini sudah terhubung ke akun Google lain. Hubungi Admin untuk bantuan.');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('sudah terhubung')) throw err;
      throw new Error(
        'Nomor WhatsApp ini mungkin sudah tercatat sebelumnya oleh Admin/PIC. Silakan hubungi Admin melalui WhatsApp agar akun Anda ditautkan.'
      );
    }

    const batch = writeBatch(db);
    if (!exists) {
      batch.set(custRef, {
        id: phone,
        name: cleanName,
        phone,
        email: emailLower,
        linkedUid: buyer.uid,
        assignedSalesId: null,
        assignedSalesName: null,
        balanceIdr: 0,
        totalOrders: 0,
        totalVolumeIdr: 0,
        firstOrderId: null,
        autoRegistered: false,
        notes: 'Aktivasi mandiri oleh pembeli.',
        active: true,
        createdBy: buyer.uid,
        lastOrderAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(custRef, {
        linkedUid: buyer.uid,
        email: emailLower,
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(userRef, {
      customerId: phone,
      phone,
      name: cleanName,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await writeAudit(
      buyer,
      'customer',
      'Aktivasi Profil Pembeli Mandiri',
      `${cleanName} (${emailLower}) mengaktifkan profil WhatsApp ${phone}.`,
      phone
    );
    return phone;
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    if (raw.includes('sudah') || raw.includes('Hubungi Admin')) throw error;
    handleFirestoreError(error, OperationType.WRITE, `customers/${phone}`);
  }
}

export interface BuyerCreateOrderInput {
  nominal: number;
  currency: CurrencyCode;
  tujuan: string;
  recipientName?: string;
  recipientPhone?: string;
  destinationLat?: number | null;
  destinationLng?: number | null;
  reservasi?: string;
  ongkir?: string;
  keterangan?: string;
  isTermDeposit?: boolean;
  termDepositAmountIdr?: number;
  termDepositDueDate?: string;
  termDepositNote?: string;
}

/**
 * Allows a verified, linked buyer to place a new exchange order directly.
 * Uses the live system exchange rate (`defaultKurs`) and routes the order to the
 * customer's assigned PIC / Agen or `'unassigned'` so any PIC / Agen can claim and prepare it.
 */
export async function createOrderByBuyer(
  buyer: UserProfile,
  customer: CustomerRecord,
  input: BuyerCreateOrderInput,
  defaultKurs: number,
  costKurs?: number | null
): Promise<string> {
  if (!buyer.customerId || customer.linkedUid !== buyer.uid) {
    throw new Error('Akun pembeli Anda belum aktif. Lengkapi nomor WhatsApp terlebih dahulu.');
  }
  const safeCustomerId = String(customer.id || '').trim();
  if (!isValidNormalizedPhone(safeCustomerId)) {
    throw new Error('ID profil pembeli (WhatsApp) tidak valid. Hubungi Admin untuk bantuan.');
  }
  const nominal = Number(input.nominal);
  const kurs = Number(defaultKurs || 4865);
  const tujuan = clip(input.tujuan, LIMITS.TUJUAN_MAX);

  if (!Number.isFinite(nominal) || nominal <= 0 || nominal > LIMITS.MAX_AMOUNT_IDR) {
    throw new Error('Nominal pesanan harus lebih dari 0.');
  }
  if (!Number.isFinite(kurs) || kurs < LIMITS.MIN_KURS || kurs > LIMITS.MAX_KURS) {
    throw new Error('Kurs sistem belum valid. Hubungi Admin.');
  }
  if (!tujuan) {
    throw new Error('Tempat / alamat pengantaran wajib diisi.');
  }

  const { idr: equivalentIdr, sar: equivalentSar } = computeEquivalent(nominal, input.currency, kurs);
  if (
    equivalentIdr <= 0 ||
    equivalentIdr > LIMITS.MAX_AMOUNT_IDR ||
    equivalentSar <= 0 ||
    equivalentSar > 50_000_000
  ) {
    throw new Error('Kalkulasi nilai tukar di luar batas sistem.');
  }

  const orderId = makeId('ORD');
  const assignedSalesId = clip(customer.assignedSalesId, 128) || 'unassigned';
  const assignedSalesName = clip(customer.assignedSalesName || 'Menunggu PIC / Agen', LIMITS.NAME_MAX);
  const safeCustomerName = clip(customer.name || buyer.name || 'Pembeli', LIMITS.NAME_MAX);

  const isTerm = Boolean(input.isTermDeposit);
  const dpAmount = isTerm
    ? Math.min(LIMITS.MAX_AMOUNT_IDR, Math.max(0, Math.round(Number(input.termDepositAmountIdr || 0))))
    : 0;

  const recipientNameRaw = clip(input.recipientName || '', LIMITS.NAME_MAX);
  const recipientPhoneRaw = (input.recipientPhone || '').trim();
  const recipientPhoneNorm = recipientPhoneRaw ? normalizePhone(recipientPhoneRaw) : '';
  if (recipientPhoneRaw && !isValidNormalizedPhone(recipientPhoneNorm)) {
    throw new Error('No. WhatsApp penerima tidak valid (8-18 digit angka).');
  }
  const hasCoords =
    typeof input.destinationLat === 'number' &&
    typeof input.destinationLng === 'number' &&
    Number.isFinite(input.destinationLat) &&
    Number.isFinite(input.destinationLng) &&
    input.destinationLat >= -90 &&
    input.destinationLat <= 90 &&
    input.destinationLng >= -180 &&
    input.destinationLng <= 180;
  const destLat = hasCoords ? Number(input.destinationLat!.toFixed(6)) : null;
  const destLng = hasCoords ? Number(input.destinationLng!.toFixed(6)) : null;
  const destMapsUrl = hasCoords
    ? `https://www.google.com/maps/search/?api=1&query=${destLat},${destLng}`
    : null;
  const validCostKurs =
    typeof costKurs === 'number' &&
    Number.isFinite(costKurs) &&
    costKurs >= LIMITS.MIN_KURS &&
    costKurs <= LIMITS.MAX_KURS
      ? costKurs
      : null;

  try {
    await setDoc(doc(db, 'orders', orderId), {
      id: orderId,
      date: todayStr(),
      customerId: safeCustomerId,
      customerName: safeCustomerName,
      buyerUid: buyer.uid,
      buyerPhone: safeCustomerId,
      nominal,
      currency: input.currency,
      kurs,
      costKurs: validCostKurs,
      equivalentIdr,
      equivalentSar,
      tujuan,
      recipientName: recipientNameRaw || null,
      recipientPhone: recipientPhoneNorm || null,
      destinationLat: destLat,
      destinationLng: destLng,
      destinationMapsUrl: destMapsUrl,
      reservasi: clip(input.reservasi, LIMITS.RESERVASI_MAX),
      ongkir: clip(input.ongkir, LIMITS.ONGKIR_MAX),
      statusTransfer: isTerm ? 'dp' : 'belum',
      paymentStatus: 'unpaid',
      paidFromBalanceIdr: 0,
      salesId: assignedSalesId,
      salesName: assignedSalesName,
      salesPhone: '',
      senderId: null,
      senderName: null,
      senderPhone: '',
      keterangan: clip(input.keterangan, LIMITS.KETERANGAN_MAX),
      status: 'pending',
      hasSenderProof: false,
      senderProofId: null,
      senderProofAt: null,
      createdBy: buyer.uid,
      createdByRole: 'pembeli',
      isTermDeposit: isTerm,
      termDepositAmountIdr: dpAmount,
      termDepositDueDate: isTerm && input.termDepositDueDate ? clip(input.termDepositDueDate, 20) : null,
      termDepositNote: isTerm && input.termDepositNote ? clip(input.termDepositNote, 300) : null,
      termDepositStatus: isTerm ? 'active' : 'none',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAudit(
      buyer,
      'order',
      'Pesanan Baru oleh Pembeli',
      `${orderId} · ${safeCustomerName} · ${nominal.toLocaleString('id-ID')} ${input.currency}${isTerm ? ' (Ajuan Deposit Berjangka)' : ''}`,
      orderId
    );
    return orderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `orders/${orderId}`);
  }
}

export interface BankSplitInput {
  bank: BankAccount;
  amount: number;
  proof?: { dataUrl: string; mimeType: 'image/jpeg' } | null;
}

export async function submitMultiBankDepositRequest(
  buyer: UserProfile,
  customer: CustomerRecord,
  splitsInput: BankSplitInput[],
  method: TxMethod,
  note: string,
  sharedProof: { dataUrl: string; mimeType: 'image/jpeg' } | null,
  idempotencyKey: string,
  orderId?: string | null
): Promise<string> {
  if (!buyer.customerId || customer.linkedUid !== buyer.uid) {
    throw new Error('Akun Anda belum terhubung ke profil pembeli. Hubungi Admin.');
  }
  if (!['transfer', 'ewallet', 'cash'].includes(method)) {
    throw new Error('Metode deposit tidak valid.');
  }
  if (!splitsInput.length || splitsInput.length > 5) {
    throw new Error('Pilih antara 1 hingga 5 rekening tujuan transfer.');
  }

  const cleanOrderId = orderId ? clip(orderId, 64) : null;
  const txType: 'deposit' | 'order_payment' = cleanOrderId ? 'order_payment' : 'deposit';

  if (cleanOrderId) {
    const orderSnap = await getDoc(doc(db, 'orders', cleanOrderId));
    if (!orderSnap.exists()) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    const targetOrder = orderSnap.data() as OrderRecord;
    if (targetOrder.status === 'cancelled') {
      throw new Error('Pesanan sudah dibatalkan sehingga pembayaran tidak dapat dikirim.');
    }
    if (
      targetOrder.paymentStatus === 'verified' ||
      targetOrder.paymentStatus === 'paid_balance' ||
      targetOrder.paymentStatus === 'refunded'
    ) {
      throw new Error('Pembayaran pesanan ini sudah terverifikasi / lunas atau sudah direfund.');
    }
  }

  const seenBanks = new Set<string>();
  const normalizedSplits: { bank: BankAccount; amount: number; proof: { dataUrl: string; mimeType: 'image/jpeg' } | null }[] = [];
  let totalAmount = 0;

  for (const s of splitsInput) {
    if (!s.bank.active) {
      throw new Error(`Rekening ${s.bank.bankName} (${s.bank.bankAccount}) sedang nonaktif.`);
    }
    if (seenBanks.has(s.bank.id)) {
      throw new Error(`Rekening ${s.bank.bankName} dipilih lebih dari sekali.`);
    }
    seenBanks.add(s.bank.id);
    const amt = Math.round(Number(s.amount));
    if (!Number.isFinite(amt) || amt <= 0 || amt > LIMITS.MAX_DEPOSIT_IDR) {
      throw new Error(`Nominal transfer ke ${s.bank.bankName} harus lebih dari Rp 0.`);
    }
    totalAmount += amt;
    normalizedSplits.push({ bank: s.bank, amount: amt, proof: s.proof || null });
  }

  if (totalAmount <= 0 || totalAmount > LIMITS.MAX_DEPOSIT_IDR) {
    throw new Error(`Total transfer harus antara Rp 1 dan Rp ${LIMITS.MAX_DEPOSIT_IDR.toLocaleString('id-ID')}.`);
  }

  const firstProofSource = sharedProof || normalizedSplits.find((s) => Boolean(s.proof))?.proof || null;
  if (!firstProofSource) {
    throw new Error('Unggah minimal 1 bukti transfer sebelum mengirim konfirmasi.');
  }

  const txId = makeId('TX');
  const primaryBank = normalizedSplits[0].bank;

  try {
    const batch = writeBatch(db);
    let fallbackProofId: string | null = null;

    if (sharedProof) {
      fallbackProofId = makeId('PRF');
      batch.set(doc(db, 'proofs', fallbackProofId), {
        id: fallbackProofId,
        kind: 'deposit_proof',
        dataUrl: sharedProof.dataUrl,
        mimeType: sharedProof.mimeType,
        uploadedBy: buyer.uid,
        buyerUid: buyer.uid,
        salesId: null,
        senderId: null,
        orderId: cleanOrderId,
        createdAt: serverTimestamp(),
      });
    }

    const bankSplitsPayload: BankSplitEntry[] = [];
    for (const item of normalizedSplits) {
      let itemProofId: string | null = null;
      if (item.proof) {
        itemProofId = makeId('PRF');
        batch.set(doc(db, 'proofs', itemProofId), {
          id: itemProofId,
          kind: 'deposit_proof',
          dataUrl: item.proof.dataUrl,
          mimeType: item.proof.mimeType,
          uploadedBy: buyer.uid,
          buyerUid: buyer.uid,
          salesId: null,
          senderId: null,
          orderId: cleanOrderId,
          createdAt: serverTimestamp(),
        });
        if (!fallbackProofId) fallbackProofId = itemProofId;
      } else {
        itemProofId = fallbackProofId;
      }
      bankSplitsPayload.push({
        bankId: item.bank.id,
        bankName: clip(item.bank.bankName, LIMITS.BANK_NAME_MAX),
        bankAccount: clip(item.bank.bankAccount, LIMITS.BANK_ACCOUNT_MAX),
        bankHolder: clip(item.bank.bankHolder, LIMITS.BANK_HOLDER_MAX),
        amount: item.amount,
        proofId: itemProofId,
      });
    }

    const primaryProofId = bankSplitsPayload[0].proofId || fallbackProofId;
    if (!primaryProofId) {
      throw new Error('Bukti transfer wajib diunggah.');
    }
    const finalSplits = bankSplitsPayload.map((s) => ({
      ...s,
      proofId: s.proofId || primaryProofId,
    }));

    const bankSummary = finalSplits
      .map((s) => `${s.bankName} ${s.bankAccount} (Rp ${s.amount.toLocaleString('id-ID')})`)
      .join(' + ');

    const defaultNote = cleanOrderId
      ? finalSplits.length > 1
        ? `Pembayaran order ${cleanOrderId} multi-rekening (${finalSplits.length} bank)`
        : `Pembayaran order ${cleanOrderId} via ${method}`
      : finalSplits.length > 1
        ? `Deposit multi-rekening (${finalSplits.length} bank) via ${method}`
        : `Deposit via ${method}`;

    batch.set(doc(db, 'transactions', txId), {
      id: txId,
      customerId: customer.id,
      buyerUid: buyer.uid,
      userName: clip(customer.name, LIMITS.NAME_MAX),
      type: txType,
      direction: 'credit',
      amount: totalAmount,
      method,
      status: 'pending',
      note: clip(note || defaultNote, LIMITS.NOTE_MAX),
      rejectReason: null,
      orderId: cleanOrderId,
      proofId: primaryProofId,
      bankId: primaryBank.id,
      bankSnapshot: {
        id: primaryBank.id,
        bankName: clip(primaryBank.bankName, LIMITS.BANK_NAME_MAX),
        bankAccount: clip(primaryBank.bankAccount, LIMITS.BANK_ACCOUNT_MAX),
        bankHolder: clip(primaryBank.bankHolder, LIMITS.BANK_HOLDER_MAX),
      },
      bankSplits: finalSplits,
      idempotencyKey: clip(idempotencyKey, 80),
      createdBy: buyer.uid,
      reviewedBy: null,
      reviewedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await writeAudit(
      buyer,
      'payment',
      cleanOrderId
        ? 'Kirim Bukti Pembayaran Order'
        : finalSplits.length > 1
          ? 'Ajukan Deposit Multi-Rekening'
          : 'Ajukan Deposit',
      `${customer.name} mengirim ${cleanOrderId ? `pembayaran ${cleanOrderId}` : 'deposit'} Rp ${totalAmount.toLocaleString('id-ID')} ke ${bankSummary}.`,
      txId
    );
    return txId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `transactions/${txId}`);
  }
}

export async function submitDepositRequest(
  buyer: UserProfile,
  customer: CustomerRecord,
  bank: BankAccount,
  amountRaw: number,
  method: TxMethod,
  note: string,
  proof: { dataUrl: string; mimeType: 'image/jpeg' },
  idempotencyKey: string
): Promise<string> {
  return submitMultiBankDepositRequest(
    buyer,
    customer,
    [{ bank, amount: amountRaw, proof }],
    method,
    note,
    null,
    idempotencyKey
  );
}

export interface AdminMultiBankDepositInput {
  customerId: string;
  mode: 'deposit' | 'order_payment';
  orderId?: string | null;
  method: TxMethod;
  note?: string;
  splits: { bank: BankAccount; amount: number }[];
}

/**
 * Allows Admin to record a buyer deposit or direct order payment split across 1–5 company bank accounts.
 * - `deposit`: credits the buyer's `balanceIdr` atomically by the combined total.
 * - `order_payment`: logs a direct multi-bank transfer received against an optional `orderId` without changing `balanceIdr`.
 */
export async function submitAdminMultiBankDeposit(
  admin: UserProfile,
  input: AdminMultiBankDepositInput
): Promise<string> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat mencatat deposit / pembayaran.');
  if (!input.customerId) throw new Error('Pilih pembeli terlebih dahulu.');
  if (!['transfer', 'ewallet', 'cash'].includes(input.method)) {
    throw new Error('Metode pembayaran tidak valid.');
  }
  if (!input.splits.length || input.splits.length > 5) {
    throw new Error('Pilih antara 1 hingga 5 rekening tujuan transfer.');
  }

  const seen = new Set<string>();
  const bankSplits: BankSplitEntry[] = [];
  let totalAmount = 0;

  for (const s of input.splits) {
    if (seen.has(s.bank.id)) {
      throw new Error(`Rekening ${s.bank.bankName} dipilih lebih dari sekali.`);
    }
    seen.add(s.bank.id);
    const amt = Math.round(Number(s.amount));
    if (!Number.isFinite(amt) || amt <= 0 || amt > LIMITS.MAX_AMOUNT_IDR) {
      throw new Error(`Nominal untuk ${s.bank.bankName} harus lebih dari Rp 0.`);
    }
    totalAmount += amt;
    bankSplits.push({
      bankId: s.bank.id,
      bankName: clip(s.bank.bankName, LIMITS.BANK_NAME_MAX),
      bankAccount: clip(s.bank.bankAccount, LIMITS.BANK_ACCOUNT_MAX),
      bankHolder: clip(s.bank.bankHolder, LIMITS.BANK_HOLDER_MAX),
      amount: amt,
      proofId: null,
    });
  }

  if (totalAmount <= 0 || totalAmount > LIMITS.MAX_AMOUNT_IDR) {
    throw new Error('Total nominal tidak valid.');
  }

  const txId = makeId('TX');
  const primaryBank = input.splits[0].bank;
  const custRef = doc(db, 'customers', input.customerId);
  const cleanOrderId = input.orderId ? clip(input.orderId, 64) : null;

  try {
    const custName = await runTransaction(db, async (trx) => {
      const custSnap = await trx.get(custRef);
      if (!custSnap.exists()) throw new Error('Data pembeli tidak ditemukan.');
      const cust = custSnap.data() as CustomerRecord;

      let orderData: OrderRecord | null = null;
      if (input.mode === 'order_payment' && cleanOrderId) {
        const orderSnap = await trx.get(doc(db, 'orders', cleanOrderId));
        if (!orderSnap.exists()) {
          throw new Error('Pesanan yang dipilih tidak ditemukan.');
        }
        orderData = orderSnap.data() as OrderRecord;
        if (orderData.customerId !== cust.id) {
          throw new Error('Pesanan tersebut bukan milik pembeli yang dipilih.');
        }
        if (orderData.status === 'cancelled') {
          throw new Error('Pesanan sudah dibatalkan. Catat dana masuk sebagai Deposit saldo jika diperlukan.');
        }
        if (
          orderData.paymentStatus === 'paid_balance' ||
          orderData.paymentStatus === 'verified' ||
          orderData.paymentStatus === 'refunded'
        ) {
          throw new Error('Pesanan ini sudah lunas / terverifikasi atau sudah direfund.');
        }
        const remainingIdr = Math.max(
          0,
          Number(orderData.equivalentIdr || 0) - Math.max(0, Number(orderData.verifiedPaidIdr || 0))
        );
        if (totalAmount > remainingIdr) {
          throw new Error(
            `Nominal melebihi sisa tagihan pesanan (Sisa: Rp ${remainingIdr.toLocaleString('id-ID')}). Catat kelebihannya sebagai Deposit saldo pembeli.`
          );
        }
      }

      if (input.mode === 'deposit') {
        trx.update(custRef, {
          balanceIdr: Number(cust.balanceIdr || 0) + totalAmount,
          updatedAt: serverTimestamp(),
        });
      } else if (orderData) {
        const nextVerified = Math.min(
          Number(orderData.equivalentIdr || 0),
          Math.max(0, Number(orderData.verifiedPaidIdr || 0)) + totalAmount
        );
        const isFullyPaid = nextVerified >= Number(orderData.equivalentIdr || 0);
        const nextPaymentStatus = isFullyPaid ? 'verified' : 'unpaid';
        const nextTransferStatus: TransferStatus = isFullyPaid
          ? 'lunas'
          : bankSplits.length > 1 || (orderData.assignedPaymentBanks?.length || 0) > 1
            ? 'mix'
            : 'cicilan';
        trx.update(doc(db, 'orders', orderData.id), {
          verifiedPaidIdr: nextVerified,
          paymentStatus: nextPaymentStatus,
          statusTransfer: nextTransferStatus,
          ...(orderData.isTermDeposit
            ? { termDepositStatus: isFullyPaid ? 'settled' : 'partial' }
            : {}),
          updatedAt: serverTimestamp(),
        });
      }

      const defaultNote =
        input.mode === 'deposit'
          ? bankSplits.length > 1
            ? `Deposit dicatat Admin (${bankSplits.length} rekening)`
            : 'Deposit dicatat Admin'
          : bankSplits.length > 1
            ? `Pembayaran order transfer langsung (${bankSplits.length} rekening)`
            : 'Pembayaran order transfer langsung';

      trx.set(doc(db, 'transactions', txId), {
        id: txId,
        customerId: cust.id,
        buyerUid: cust.linkedUid || null,
        userName: clip(cust.name, LIMITS.NAME_MAX),
        type: input.mode,
        direction: 'credit',
        amount: totalAmount,
        method: input.method,
        status: 'approved',
        note: clip(input.note || defaultNote, LIMITS.NOTE_MAX),
        rejectReason: null,
        orderId: input.mode === 'order_payment' ? cleanOrderId : null,
        proofId: null,
        bankId: primaryBank.id,
        bankSnapshot: {
          id: primaryBank.id,
          bankName: clip(primaryBank.bankName, LIMITS.BANK_NAME_MAX),
          bankAccount: clip(primaryBank.bankAccount, LIMITS.BANK_ACCOUNT_MAX),
          bankHolder: clip(primaryBank.bankHolder, LIMITS.BANK_HOLDER_MAX),
        },
        bankSplits,
        idempotencyKey: `ADM-${txId}`,
        createdBy: admin.uid,
        reviewedBy: admin.uid,
        reviewedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return cust.name;
    });

    const summary = bankSplits
      .map((s) => `${s.bankName} ${s.bankAccount} (Rp ${s.amount.toLocaleString('id-ID')})`)
      .join(' + ');

    await writeAudit(
      admin,
      'payment',
      input.mode === 'deposit' ? 'Catat Deposit Multi-Rekening' : 'Catat Pembayaran Multi-Rekening',
      `${custName} · Rp ${totalAmount.toLocaleString('id-ID')} via ${summary}${cleanOrderId ? ` (${cleanOrderId})` : ''}.`,
      txId
    );
    return txId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `transactions/${txId}`);
  }
}

export interface ReviewPaymentResult {
  type: TransactionRecord['type'];
  orderId: string | null;
  isFullyPaid: boolean;
  verifiedPaidIdr: number;
  excessIdr: number;
}

export async function reviewDepositRequest(
  admin: UserProfile,
  txId: string,
  decision: 'approved' | 'rejected',
  rejectReason?: string
): Promise<ReviewPaymentResult> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat memverifikasi pembayaran.');
  const txRef = doc(db, 'transactions', txId);
  const overpayTxId = makeId('TX');

  try {
    const info = await runTransaction(db, async (trx) => {
      const txSnap = await trx.get(txRef);
      if (!txSnap.exists()) throw new Error('Transaksi tidak ditemukan.');
      const tx = txSnap.data() as TransactionRecord;
      if ((tx.type !== 'deposit' && tx.type !== 'order_payment') || tx.status !== 'pending') {
        throw new Error('Transaksi ini sudah diproses sebelumnya.');
      }

      let isFullyPaid = false;
      let nextVerifiedPaidIdr = 0;
      let excessIdr = 0;

      if (decision === 'approved') {
        if (tx.type === 'deposit') {
          const custRef = doc(db, 'customers', tx.customerId);
          const custSnap = await trx.get(custRef);
          if (!custSnap.exists()) throw new Error('Data pembeli tidak ditemukan.');
          const cust = custSnap.data() as CustomerRecord;
          trx.update(custRef, {
            balanceIdr: Number(cust.balanceIdr || 0) + Number(tx.amount),
            updatedAt: serverTimestamp(),
          });
        } else if (tx.type === 'order_payment' && tx.orderId) {
          const orderRef = doc(db, 'orders', tx.orderId);
          const orderSnap = await trx.get(orderRef);
          if (!orderSnap.exists()) throw new Error('Data pesanan terkait tidak ditemukan.');
          const order = orderSnap.data() as OrderRecord;
          if (order.status === 'cancelled') {
            throw new Error('Pesanan sudah dibatalkan sehingga pembayaran tidak dapat diverifikasi.');
          }
          if (
            order.paymentStatus === 'paid_balance' ||
            order.paymentStatus === 'verified' ||
            order.paymentStatus === 'refunded'
          ) {
            throw new Error(
              'Pesanan ini sudah lunas / terverifikasi atau sudah direfund. Tolak bukti duplikat ini atau catat sebagai Deposit saldo.'
            );
          }

          const orderTotal = Math.max(0, Number(order.equivalentIdr || 0));
          const rawTotal = Math.max(0, Number(order.verifiedPaidIdr || 0)) + Number(tx.amount);
          excessIdr = rawTotal > orderTotal ? Math.round(rawTotal - orderTotal) : 0;
          nextVerifiedPaidIdr = Math.min(orderTotal, rawTotal);
          isFullyPaid = nextVerifiedPaidIdr >= orderTotal;
          const nextPaymentStatus = isFullyPaid ? 'verified' : 'unpaid';
          const nextTransferStatus: TransferStatus = isFullyPaid
            ? 'lunas'
            : (order.assignedPaymentBanks?.length || 0) > 1 || (tx.bankSplits?.length || 0) > 1
              ? 'mix'
              : 'cicilan';

          // Read customer doc BEFORE any writes if we need to credit overpayment
          let overpayCust: CustomerRecord | null = null;
          const overpayCustRef = doc(db, 'customers', tx.customerId);
          if (excessIdr > 0) {
            const overpayCustSnap = await trx.get(overpayCustRef);
            if (!overpayCustSnap.exists()) {
              throw new Error('Data pembeli tidak ditemukan untuk mengkreditkan kelebihan pembayaran.');
            }
            overpayCust = overpayCustSnap.data() as CustomerRecord;
          }

          trx.update(orderRef, {
            verifiedPaidIdr: nextVerifiedPaidIdr,
            paymentStatus: nextPaymentStatus,
            statusTransfer: nextTransferStatus,
            ...(order.isTermDeposit
              ? { termDepositStatus: isFullyPaid ? 'settled' : 'partial' }
              : {}),
            updatedAt: serverTimestamp(),
          });

          if (excessIdr > 0 && overpayCust) {
            trx.update(overpayCustRef, {
              balanceIdr: Number(overpayCust.balanceIdr || 0) + excessIdr,
              updatedAt: serverTimestamp(),
            });
            trx.set(doc(db, 'transactions', overpayTxId), {
              id: overpayTxId,
              customerId: tx.customerId,
              buyerUid: tx.buyerUid || overpayCust.linkedUid || null,
              userName: tx.userName,
              type: 'deposit',
              direction: 'credit',
              amount: excessIdr,
              method: tx.method,
              status: 'approved',
              note: clip(
                `Kelebihan pembayaran order ${order.id} (ref ${tx.id}) otomatis masuk ke saldo`,
                LIMITS.NOTE_MAX
              ),
              rejectReason: null,
              orderId: null,
              proofId: null,
              bankId: tx.bankId || null,
              bankSnapshot: tx.bankSnapshot || null,
              idempotencyKey: `OVERPAY-${tx.id}`,
              createdBy: admin.uid,
              reviewedBy: admin.uid,
              reviewedAt: serverTimestamp(),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        trx.update(txRef, {
          status: 'approved',
          reviewedBy: admin.uid,
          reviewedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const cleanReason = clip(rejectReason || 'Bukti tidak valid / dana belum masuk.', 300);
        trx.update(txRef, {
          status: 'rejected',
          rejectReason: cleanReason,
          note: clip(`${tx.note} · Ditolak: ${cleanReason}`, LIMITS.NOTE_MAX),
          reviewedBy: admin.uid,
          reviewedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return {
        userName: tx.userName,
        amount: tx.amount,
        type: tx.type,
        orderId: tx.orderId || null,
        isFullyPaid,
        verifiedPaidIdr: nextVerifiedPaidIdr,
        excessIdr,
      };
    });

    const label = info.type === 'order_payment' ? 'Pembayaran Order' : 'Deposit';
    await writeAudit(
      admin,
      'payment',
      decision === 'approved'
        ? info.isFullyPaid
          ? 'Pembayaran Terverifikasi (Lunas)'
          : `Setujui ${label}`
        : `Tolak ${label}`,
      `${info.userName}${info.orderId ? ` · ${info.orderId}` : ''} · Rp ${info.amount.toLocaleString('id-ID')}${info.isFullyPaid ? ' · Status: Pembayaran Terverifikasi' : ''}${info.excessIdr > 0 ? ` · Kelebihan Rp ${info.excessIdr.toLocaleString('id-ID')} masuk saldo` : ''}${decision === 'rejected' && rejectReason ? ` (${rejectReason})` : ''}`,
      txId
    );
    return {
      type: info.type,
      orderId: info.orderId,
      isFullyPaid: info.isFullyPaid,
      verifiedPaidIdr: info.verifiedPaidIdr,
      excessIdr: info.excessIdr,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `transactions/${txId}`);
  }
}

export async function submitBalanceAdjustment(
  admin: UserProfile,
  customerId: string,
  direction: TxDirection,
  amountRaw: number,
  note: string
): Promise<void> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat menyesuaikan saldo.');
  const amount = Math.round(Number(amountRaw));
  if (!Number.isFinite(amount) || amount <= 0 || amount > LIMITS.MAX_AMOUNT_IDR) {
    throw new Error('Jumlah penyesuaian harus lebih dari 0.');
  }
  const txId = makeId('TX');
  const custRef = doc(db, 'customers', customerId);

  try {
    const custName = await runTransaction(db, async (trx) => {
      const custSnap = await trx.get(custRef);
      if (!custSnap.exists()) throw new Error('Pembeli tidak ditemukan.');
      const cust = custSnap.data() as CustomerRecord;
      const cur = Number(cust.balanceIdr || 0);
      const next = direction === 'credit' ? cur + amount : cur - amount;
      if (next < 0) {
        throw new Error(`Saldo tidak boleh negatif (Saldo saat ini: Rp ${cur.toLocaleString('id-ID')}).`);
      }
      trx.update(custRef, {
        balanceIdr: next,
        updatedAt: serverTimestamp(),
      });
      trx.set(doc(db, 'transactions', txId), {
        id: txId,
        customerId: cust.id,
        buyerUid: cust.linkedUid || null,
        userName: cust.name,
        type: 'adjustment',
        direction,
        amount,
        method: 'system',
        status: 'approved',
        note: clip(note || `Penyesuaian saldo oleh ${admin.name}`, LIMITS.NOTE_MAX),
        rejectReason: null,
        orderId: null,
        proofId: null,
        bankId: null,
        bankSnapshot: null,
        idempotencyKey: `ADJ-${txId}`,
        createdBy: admin.uid,
        reviewedBy: admin.uid,
        reviewedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return cust.name;
    });

    await writeAudit(
      admin,
      'payment',
      'Penyesuaian Saldo',
      `${custName} ${direction === 'credit' ? '+' : '-'}Rp ${amount.toLocaleString('id-ID')}.`,
      txId
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `transactions/${txId}`);
  }
}

export async function submitDeliveryProof(
  sender: UserProfile,
  order: OrderRecord,
  proof: { dataUrl: string; mimeType: 'image/jpeg' }
): Promise<void> {
  if (sender.role !== 'pengirim' && sender.role !== 'admin') {
    throw new Error('Hanya Pengirim atau Admin yang dapat mengunggah bukti penyerahan.');
  }
  if (order.status !== 'processing') {
    throw new Error('Bukti hanya dapat diunggah saat pesanan berstatus Diproses.');
  }
  const proofId = makeId('PRF');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'proofs', proofId), {
      id: proofId,
      kind: 'delivery_proof',
      dataUrl: proof.dataUrl,
      mimeType: proof.mimeType,
      uploadedBy: sender.uid,
      buyerUid: order.buyerUid || null,
      salesId: order.salesId,
      senderId: order.senderId || sender.uid,
      orderId: order.id,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'orders', order.id), {
      status: 'sent',
      hasSenderProof: true,
      senderProofId: proofId,
      senderProofAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await writeAudit(sender, 'order', 'Unggah Bukti Penyerahan', `${order.id} · ${order.customerName} ditandai terkirim.`, order.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `orders/${order.id}`);
  }
}

export async function fetchProofImage(proofId: string): Promise<ProofRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'proofs', proofId));
    if (!snap.exists()) return null;
    return snap.data() as ProofRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `proofs/${proofId}`);
  }
}

export async function saveBankAccount(
  admin: UserProfile,
  bank: { id?: string; bankName: string; bankAccount: string; bankHolder: string; active: boolean }
): Promise<void> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat mengelola rekening.');
  const bankName = clip(bank.bankName, LIMITS.BANK_NAME_MAX);
  const bankAccount = clip(bank.bankAccount, LIMITS.BANK_ACCOUNT_MAX);
  const bankHolder = clip(bank.bankHolder, LIMITS.BANK_HOLDER_MAX);
  if (bankName.length < 2 || bankAccount.length < 5 || bankHolder.length < 2) {
    throw new Error('Nama bank, nomor rekening, dan atas nama wajib diisi dengan benar.');
  }
  if (!/^[0-9\-\s]+$/.test(bankAccount)) {
    throw new Error('Nomor rekening hanya boleh berisi angka, spasi, atau tanda hubung.');
  }

  const isEdit = Boolean(bank.id);
  const id = bank.id || makeId('BANK');
  try {
    if (isEdit) {
      await updateDoc(doc(db, 'banks', id), {
        bankName,
        bankAccount,
        bankHolder,
        active: bank.active,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'banks', id), {
        id,
        bankName,
        bankAccount,
        bankHolder,
        active: bank.active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await writeAudit(admin, 'bank', isEdit ? 'Edit Rekening' : 'Tambah Rekening', `${bankName} · ${bankAccount} a.n ${bankHolder}`, id);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `banks/${id}`);
  }
}

export async function deleteBankAccount(admin: UserProfile, bank: BankAccount): Promise<void> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat menghapus rekening.');
  try {
    await deleteDoc(doc(db, 'banks', bank.id));
    await writeAudit(admin, 'bank', 'Hapus Rekening', `${bank.bankName} · ${bank.bankAccount}`, bank.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `banks/${bank.id}`);
  }
}

export async function saveGlobalSettings(
  admin: UserProfile,
  settings: {
    commissionEnabled: boolean;
    commissionRate: number;
    defaultKurs: number;
    costKurs?: number | null;
    businessName: string;
    supportPhone?: string;
  }
): Promise<void> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat mengubah pengaturan.');
  const commissionEnabled = Boolean(settings.commissionEnabled);
  const commissionRate = Number(settings.commissionRate);
  const defaultKurs = Number(settings.defaultKurs);
  const hasCostKurs =
    settings.costKurs !== undefined && settings.costKurs !== null && Number(settings.costKurs) > 0;
  const costKurs = hasCostKurs ? Number(settings.costKurs) : null;
  const businessName = clip(settings.businessName, 100);
  const supportPhoneRaw = (settings.supportPhone || '').trim();
  const supportPhone = supportPhoneRaw ? normalizePhone(supportPhoneRaw) : '';
  if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > LIMITS.MAX_COMMISSION) {
    throw new Error(`Komisi PIC / Agen harus antara 0% dan ${LIMITS.MAX_COMMISSION}%.`);
  }
  if (!Number.isFinite(defaultKurs) || defaultKurs < LIMITS.MIN_KURS || defaultKurs > LIMITS.MAX_KURS) {
    throw new Error('Kurs default tidak valid.');
  }
  if (costKurs !== null && (!Number.isFinite(costKurs) || costKurs < LIMITS.MIN_KURS || costKurs > LIMITS.MAX_KURS)) {
    throw new Error('Kurs modal / beli tidak valid.');
  }
  if (businessName.length < 2) throw new Error('Nama usaha minimal 2 karakter.');
  if (supportPhoneRaw && !isValidNormalizedPhone(supportPhone)) {
    throw new Error('No. WhatsApp Admin / CS tidak valid (8-18 digit angka).');
  }

  try {
    const settingsRef = doc(db, 'settings', 'global');
    const existingSnap = await getDoc(settingsRef);
    const existingSar = existingSnap.exists()
      ? Math.max(0, Number((existingSnap.data() as GlobalSettings).cashSarBalance ?? 0))
      : 0;
    const syncedCashIdr = Math.round(existingSar * defaultKurs);

    const batch = writeBatch(db);
    batch.set(
      settingsRef,
      {
        commissionEnabled,
        commissionRate,
        defaultKurs,
        costKurs,
        businessName,
        supportPhone,
        ...(existingSnap.exists() ? { cashIdrBalance: syncedCashIdr } : {}),
        updatedBy: admin.uid,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    batch.set(doc(db, 'publicConfig', 'contact'), {
      businessName,
      supportPhone,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await writeAudit(
      admin,
      'settings',
      'Ubah Pengaturan',
      `Komisi: ${commissionEnabled ? `Aktif (${commissionRate}%)` : 'Nonaktif'}, Kurs Jual: Rp ${defaultKurs.toLocaleString('id-ID')}${costKurs ? `, Kurs Modal: Rp ${costKurs.toLocaleString('id-ID')}` : ''}${supportPhone ? `, WA: ${supportPhone}` : ''}`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/global');
  }
}

export async function updateUserRoleAndProfile(
  admin: UserProfile,
  target: UserProfile,
  next: {
    name: string;
    phone: string;
    role: UserRole;
    active: boolean;
    investorCapitalIdr?: number | null;
    investorSharePercent?: number | null;
  }
): Promise<void> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat mengubah hak akses.');
  if (target.email === BOOTSTRAP_ADMIN_EMAIL && next.role !== 'admin') {
    throw new Error('Akun admin utama tidak dapat diturunkan perannya.');
  }
  const cleanName = clip(next.name, LIMITS.NAME_MAX);
  const cleanPhone = normalizePhone(next.phone);
  if (!cleanName) throw new Error('Nama wajib diisi.');

  const investorCapital =
    next.role === 'investor' && next.investorCapitalIdr !== undefined && next.investorCapitalIdr !== null
      ? Math.min(500_000_000_000, Math.max(0, Math.round(Number(next.investorCapitalIdr) || 0)))
      : null;
  const investorShare =
    next.role === 'investor' && next.investorSharePercent !== undefined && next.investorSharePercent !== null
      ? Math.min(100, Math.max(0, Number(next.investorSharePercent) || 0))
      : null;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', target.uid), {
      name: cleanName,
      phone: cleanPhone,
      role: next.role,
      active: next.active,
      investorCapitalIdr: investorCapital,
      investorSharePercent: investorShare,
      updatedAt: serverTimestamp(),
    });

    const adminRef = doc(db, 'admins', target.uid);
    const staffRef = doc(db, 'staffDirectory', target.uid);

    if (next.role === 'admin' && next.active) {
      batch.set(adminRef, {
        uid: target.uid,
        email: target.email,
        grantedAt: serverTimestamp(),
        grantedBy: admin.uid,
      });
    } else if (target.uid !== admin.uid && target.email !== BOOTSTRAP_ADMIN_EMAIL) {
      batch.delete(adminRef);
    }

    if (next.role === 'admin' || next.role === 'sales' || next.role === 'pengirim') {
      batch.set(staffRef, {
        uid: target.uid,
        name: cleanName,
        role: next.role,
        phone: cleanPhone,
        active: next.active,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.delete(staffRef);
    }

    // Always clear any matching invite after an explicit Admin role/status update so stale invites cannot re-escalate on next login
    const targetEmailLower = target.email.trim().toLowerCase();
    if (isValidEmailFormat(targetEmailLower)) {
      batch.delete(doc(db, 'staffInvites', targetEmailLower));
    }

    await batch.commit();
    await writeAudit(
      admin,
      'user',
      'Ubah Peran Pengguna',
      `${cleanName} (${target.email}) → ${next.role}${next.active ? ' (Aktif)' : ' (Nonaktif)'}${next.role === 'investor' && investorShare !== null ? ` · Bagi Hasil ${investorShare}%` : ''}`,
      target.uid
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${target.uid}`);
  }
}

export async function addOrInviteStaffMember(
  admin: UserProfile,
  input: {
    name: string;
    email: string;
    phone: string;
    role: 'admin' | 'sales' | 'pengirim' | 'pembeli' | 'investor';
    customerId?: string | null;
    investorCapitalIdr?: number | null;
    investorSharePercent?: number | null;
  },
  existingUsers: UserProfile[]
): Promise<'promoted' | 'invited' | 'invited_with_customer'> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat menambahkan akun.');
  const name = clip(input.name, LIMITS.NAME_MAX);
  const emailLower = input.email.trim().toLowerCase();
  const phoneRaw = input.phone.trim();
  const phone = phoneRaw ? normalizePhone(phoneRaw) : '';
  const invCap =
    input.role === 'investor' && input.investorCapitalIdr !== undefined && input.investorCapitalIdr !== null
      ? Math.min(500_000_000_000, Math.max(0, Math.round(Number(input.investorCapitalIdr) || 0)))
      : null;
  const invShare =
    input.role === 'investor' && input.investorSharePercent !== undefined && input.investorSharePercent !== null
      ? Math.min(100, Math.max(0, Number(input.investorSharePercent) || 0))
      : null;

  if (!name) throw new Error('Nama lengkap wajib diisi.');
  if (!isValidEmailFormat(emailLower)) {
    throw new Error('Format email Google tidak valid (contoh: nama@gmail.com).');
  }
  if (phoneRaw && !isValidNormalizedPhone(phone)) {
    throw new Error('No. WhatsApp tidak valid (8-18 digit angka, contoh: 081234567890).');
  }
  if (input.role === 'pembeli' && !phone) {
    throw new Error('No. WhatsApp wajib diisi untuk Pembeli agar profil saldo & transaksi langsung aktif.');
  }
  if (emailLower === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    throw new Error('Email ini sudah terdaftar sebagai Admin utama.');
  }

  const matchedUser = existingUsers.find((u) => u.email.trim().toLowerCase() === emailLower);
  if (matchedUser) {
    if (matchedUser.role === 'admin' && input.role !== 'admin') {
      throw new Error('Akun ini sudah menjadi Admin. Ubah melalui tombol Atur Akses jika diperlukan.');
    }
    await updateUserRoleAndProfile(admin, matchedUser, {
      name,
      phone: phone || matchedUser.phone || '',
      role: input.role,
      active: true,
      investorCapitalIdr: invCap,
      investorSharePercent: invShare,
    });
    if (input.role === 'pembeli' && (input.customerId || phone)) {
      await createAndLinkCustomerToUser(admin, {
        ...matchedUser,
        name,
        phone: phone || matchedUser.phone || '',
        role: 'pembeli',
      }, {
        name,
        phone: input.customerId || phone,
      });
    }
    return 'promoted';
  }

  const inviteRef = doc(db, 'staffInvites', emailLower);
  try {
    const existingSnap = await getDoc(inviteRef);
    const batch = writeBatch(db);
    let resolvedCustomerId: string | null = null;
    let customerCreated = false;

    if (input.role === 'pembeli') {
      resolvedCustomerId = input.customerId || phone;
      if (resolvedCustomerId && isValidNormalizedPhone(resolvedCustomerId)) {
        const custRef = doc(db, 'customers', resolvedCustomerId);
        const custSnap = await getDoc(custRef);
        if (!custSnap.exists()) {
          batch.set(custRef, {
            id: resolvedCustomerId,
            name,
            phone: resolvedCustomerId,
            email: emailLower,
            linkedUid: null,
            assignedSalesId: admin.uid,
            assignedSalesName: admin.name,
            balanceIdr: 0,
            totalOrders: 0,
            totalVolumeIdr: 0,
            firstOrderId: null,
            autoRegistered: false,
            notes: 'Dibuat otomatis saat pendaftaran akun pembeli.',
            active: true,
            createdBy: admin.uid,
            lastOrderAt: null,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          customerCreated = true;
        } else {
          batch.update(custRef, {
            name,
            email: emailLower,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    if (existingSnap.exists()) {
      batch.update(inviteRef, {
        name,
        phone,
        role: input.role,
        customerId: input.role === 'pembeli' ? resolvedCustomerId : null,
        investorCapitalIdr: invCap,
        investorSharePercent: invShare,
        active: true,
        invitedBy: admin.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(inviteRef, {
        email: emailLower,
        name,
        phone,
        role: input.role,
        customerId: input.role === 'pembeli' ? resolvedCustomerId : null,
        investorCapitalIdr: invCap,
        investorSharePercent: invShare,
        active: true,
        invitedBy: admin.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    const roleName =
      input.role === 'admin'
        ? 'Admin'
        : input.role === 'sales'
          ? 'PIC / Agen'
          : input.role === 'pengirim'
            ? 'Pengirim'
            : input.role === 'investor'
              ? 'Investor'
              : 'Pembeli';
    await writeAudit(
      admin,
      'user',
      input.role === 'pembeli' ? 'Tambah Undangan Pembeli' : 'Tambah Undangan Tim',
      `${name} (${emailLower}) didaftarkan sebagai ${roleName}${customerCreated ? ` · Profil CRM ${resolvedCustomerId} dibuat otomatis` : ''}.`,
      emailLower
    );
    return customerCreated ? 'invited_with_customer' : 'invited';
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `staffInvites/${emailLower}`);
  }
}

export interface CreateAccountWithPasswordResult {
  uid: string;
  email: string;
  name: string;
  phone: string;
  role: 'admin' | 'sales' | 'pengirim' | 'pembeli' | 'investor';
  password: string;
  customerCreated: boolean;
}

/**
 * Admin creates a real Email + Password Firebase Auth account for Kurir, PIC/Agen, Investor, Admin, or Pembeli
 * without logging out the current Admin session.
 */
export async function createAccountByAdminWithPassword(
  admin: UserProfile,
  input: {
    name: string;
    email: string;
    password: string;
    phone: string;
    role: 'admin' | 'sales' | 'pengirim' | 'pembeli' | 'investor';
    investorCapitalIdr?: number | null;
    investorSharePercent?: number | null;
  },
  existingUsers: UserProfile[]
): Promise<CreateAccountWithPasswordResult> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat membuat akun baru.');
  const name = clip(input.name, LIMITS.NAME_MAX);
  const emailLower = input.email.trim().toLowerCase();
  const password = input.password;
  const phoneRaw = input.phone.trim();
  const phone = phoneRaw ? normalizePhone(phoneRaw) : '';
  const invCap =
    input.role === 'investor' && input.investorCapitalIdr !== undefined && input.investorCapitalIdr !== null
      ? Math.min(500_000_000_000, Math.max(0, Math.round(Number(input.investorCapitalIdr) || 0)))
      : null;
  const invShare =
    input.role === 'investor' && input.investorSharePercent !== undefined && input.investorSharePercent !== null
      ? Math.min(100, Math.max(0, Number(input.investorSharePercent) || 0))
      : null;

  if (!name) throw new Error('Nama lengkap wajib diisi.');
  if (!isValidEmailFormat(emailLower)) {
    throw new Error('Format email tidak valid (contoh: nama@gmail.com).');
  }
  if (!password || password.length < 6) {
    throw new Error('Password awal wajib minimal 6 karakter.');
  }
  if (phoneRaw && !isValidNormalizedPhone(phone)) {
    throw new Error('No. WhatsApp tidak valid (8-18 digit angka, contoh: 081234567890).');
  }
  if (input.role === 'pembeli' && !phone) {
    throw new Error('No. WhatsApp wajib diisi untuk Pembeli.');
  }
  if (emailLower === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    throw new Error('Email ini sudah terdaftar sebagai Admin utama.');
  }
  if (existingUsers.some((u) => u.email.trim().toLowerCase() === emailLower)) {
    throw new Error('Email ini sudah memiliki profil aktif. Kosongkan password atau gunakan tombol Atur Akses untuk mengubah peran.');
  }

  // Create Firebase Auth account on isolated secondary app so Admin stays logged in
  const createdAuth = await createAuthUserAsAdmin(name, emailLower, password);

  try {
    const batch = writeBatch(db);
    let resolvedCustomerId: string | null = null;
    let customerCreated = false;

    if (input.role === 'pembeli' && phone && isValidNormalizedPhone(phone)) {
      resolvedCustomerId = phone;
      const custRef = doc(db, 'customers', phone);
      const custSnap = await getDoc(custRef);
      if (!custSnap.exists()) {
        batch.set(custRef, {
          id: phone,
          name,
          phone,
          email: emailLower,
          linkedUid: createdAuth.uid,
          assignedSalesId: admin.uid,
          assignedSalesName: admin.name,
          balanceIdr: 0,
          totalOrders: 0,
          totalVolumeIdr: 0,
          firstOrderId: null,
          autoRegistered: false,
          notes: 'Dibuat dari halaman Admin dengan Email & Password.',
          active: true,
          createdBy: admin.uid,
          lastOrderAt: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        customerCreated = true;
      } else if (!(custSnap.data() as CustomerRecord).linkedUid) {
        batch.update(custRef, {
          name,
          email: emailLower,
          linkedUid: createdAuth.uid,
          updatedAt: serverTimestamp(),
        });
      }
    }

    batch.set(doc(db, 'users', createdAuth.uid), {
      uid: createdAuth.uid,
      name,
      email: emailLower,
      phone,
      role: input.role,
      customerId: input.role === 'pembeli' ? resolvedCustomerId : null,
      ...(input.role === 'investor'
        ? {
            investorCapitalIdr: invCap,
            investorSharePercent: invShare,
          }
        : {}),
      active: true,
      photoURL: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (input.role === 'admin') {
      batch.set(doc(db, 'admins', createdAuth.uid), {
        uid: createdAuth.uid,
        email: emailLower,
        grantedAt: serverTimestamp(),
        grantedBy: admin.uid,
      });
    }

    if (input.role === 'admin' || input.role === 'sales' || input.role === 'pengirim') {
      batch.set(doc(db, 'staffDirectory', createdAuth.uid), {
        uid: createdAuth.uid,
        name,
        role: input.role,
        phone,
        active: true,
        updatedAt: serverTimestamp(),
      });
    }

    // Mirror to staffInvites for consistent audit/lookup
    batch.set(doc(db, 'staffInvites', emailLower), {
      email: emailLower,
      name,
      phone,
      role: input.role,
      customerId: input.role === 'pembeli' ? resolvedCustomerId : null,
      investorCapitalIdr: invCap,
      investorSharePercent: invShare,
      active: true,
      invitedBy: admin.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    const roleLabel =
      input.role === 'admin'
        ? 'Admin'
        : input.role === 'sales'
          ? 'PIC / Agen'
          : input.role === 'pengirim'
            ? 'Pengirim'
            : input.role === 'investor'
              ? 'Investor'
              : 'Pembeli';
    await writeAudit(
      admin,
      'user',
      'Buat Akun Email & Password',
      `${name} (${emailLower}) dibuat sebagai ${roleLabel} langsung dari halaman Admin.`,
      createdAuth.uid
    );
    return {
      uid: createdAuth.uid,
      email: emailLower,
      name,
      phone,
      role: input.role,
      password,
      customerCreated,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${createdAuth.uid}`);
  }
}

export async function deleteStaffInvite(actor: UserProfile, invite: StaffInviteRecord): Promise<void> {
  const canDelete =
    actor.role === 'admin' ||
    (actor.role === 'sales' && invite.role === 'pembeli' && invite.invitedBy === actor.uid);
  if (!canDelete) {
    throw new Error('Anda hanya dapat menghapus undangan pembeli yang Anda daftarkan.');
  }
  try {
    await deleteDoc(doc(db, 'staffInvites', invite.email));
    await writeAudit(actor, 'user', 'Batalkan / Hapus Undangan', `${invite.name} (${invite.email}) dihapus.`, invite.email);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `staffInvites/${invite.email}`);
  }
}

/**
 * Rejects a registered/pending user account by deactivating it (`active: false`),
 * revoking admin/staff directory markers, and clearing any pending email invite.
 * Using `active: false` ensures the user cannot auto-recreate an active profile on next login.
 */
export async function rejectUserRegistration(
  admin: UserProfile,
  target: UserProfile,
  reason?: string
): Promise<void> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat menangguhkan akun pengguna.');
  if (target.uid === admin.uid) throw new Error('Anda tidak dapat menangguhkan atau menonaktifkan akun Anda sendiri.');
  if (target.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) {
    throw new Error('Akun admin utama tidak dapat ditangguhkan atau dinonaktifkan.');
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', target.uid), {
      active: false,
      updatedAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'admins', target.uid));
    batch.delete(doc(db, 'staffDirectory', target.uid));
    const targetEmailLower = target.email.trim().toLowerCase();
    if (isValidEmailFormat(targetEmailLower)) {
      batch.delete(doc(db, 'staffInvites', targetEmailLower));
    }
    await batch.commit();

    const cleanReason = clip(reason || '', 240);
    await writeAudit(
      admin,
      'user',
      'Tangguhkan Akun',
      `${target.name} (${target.email}) · ${target.role} ditangguhkan / dinonaktifkan sementara.${cleanReason ? ` Alasan: ${cleanReason}` : ''}`,
      target.uid
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${target.uid}`);
  }
}

/**
 * Permanently deletes a user profile document from Firestore along with role markers and pending invite.
 * If linked to a CRM customer, unlinks `linkedUid` while keeping customer & order history intact.
 */
export async function deleteUserAccount(admin: UserProfile, target: UserProfile): Promise<void> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat menghapus pengguna.');
  if (target.uid === admin.uid) throw new Error('Anda tidak dapat menghapus akun Anda sendiri.');
  if (target.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) {
    throw new Error('Akun admin utama tidak dapat dihapus.');
  }

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', target.uid));
    batch.delete(doc(db, 'admins', target.uid));
    batch.delete(doc(db, 'staffDirectory', target.uid));
    const targetEmailLower = target.email.trim().toLowerCase();
    if (isValidEmailFormat(targetEmailLower)) {
      batch.delete(doc(db, 'staffInvites', targetEmailLower));
    }
    if (target.customerId) {
      batch.update(doc(db, 'customers', target.customerId), {
        linkedUid: null,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    await writeAudit(
      admin,
      'user',
      'Hapus Pengguna',
      `Pengguna ${target.name} (${target.email}) · ${target.role} dihapus permanen dari aplikasi.`,
      target.uid
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${target.uid}`);
  }
}

/**
 * Links an authenticated Google buyer account (`users/{uid}`) to a CRM customer (`customers/{phone}`),
 * and backfills `buyerUid` on historical orders & transactions so the buyer can immediately see them.
 */
export async function linkUserToCustomer(
  admin: UserProfile,
  targetUser: UserProfile,
  customer: CustomerRecord
): Promise<{ syncedOrders: number; syncedTx: number }> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat menautkan akun pembeli.');
  const safePhone = normalizePhone(customer.id || customer.phone);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.uid), {
      customerId: customer.id,
      phone: isValidNormalizedPhone(safePhone) ? safePhone : customer.id,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'customers', customer.id), {
      linkedUid: targetUser.uid,
      email: targetUser.email.trim().toLowerCase(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    // Sync historical orders and transactions belonging to this customer
    let syncedOrders = 0;
    let syncedTx = 0;
    try {
      const ordersSnap = await getDocs(
        query(collection(db, 'orders'), where('customerId', '==', customer.id), limit(100))
      );
      const txSnap = await getDocs(
        query(collection(db, 'transactions'), where('customerId', '==', customer.id), limit(100))
      );

      const syncBatch = writeBatch(db);
      ordersSnap.forEach((d) => {
        if ((d.data() as OrderRecord).buyerUid !== targetUser.uid) {
          syncBatch.update(d.ref, { buyerUid: targetUser.uid, updatedAt: serverTimestamp() });
          syncedOrders++;
        }
      });
      txSnap.forEach((d) => {
        if ((d.data() as TransactionRecord).buyerUid !== targetUser.uid) {
          syncBatch.update(d.ref, { buyerUid: targetUser.uid, updatedAt: serverTimestamp() });
          syncedTx++;
        }
      });
      if (syncedOrders > 0 || syncedTx > 0) {
        await syncBatch.commit();
      }
    } catch {
      // Non-blocking: buyer account is already linked cleanly
    }

    await writeAudit(
      admin,
      'customer',
      'Tautkan Akun Pembeli',
      `${targetUser.email} ditautkan ke ${customer.name} (${customer.phone}) · ${syncedOrders} order, ${syncedTx} transaksi disinkronkan.`,
      customer.id
    );
    return { syncedOrders, syncedTx };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `customers/${customer.id}`);
  }
}

/**
 * Creates a CRM customer profile (or updates an existing one keyed by WhatsApp phone)
 * and immediately links it to an authenticated Google buyer account (`users/{uid}`).
 */
export async function createAndLinkCustomerToUser(
  admin: UserProfile,
  targetUser: UserProfile,
  input: { name: string; phone: string; notes?: string }
): Promise<{ customerId: string; created: boolean; syncedOrders: number; syncedTx: number }> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat menautkan akun pembeli.');
  const cleanName = clip(input.name || targetUser.name, LIMITS.NAME_MAX);
  const phone = normalizePhone(input.phone);
  if (!cleanName) throw new Error('Nama lengkap pembeli wajib diisi.');
  if (!isValidNormalizedPhone(phone)) {
    throw new Error('No. WhatsApp wajib valid (8-18 digit angka, contoh: 081234567890).');
  }

  const custRef = doc(db, 'customers', phone);
  try {
    const snap = await getDoc(custRef);
    const created = !snap.exists();
    const batch = writeBatch(db);
    if (created) {
      batch.set(custRef, {
        id: phone,
        name: cleanName,
        phone,
        email: targetUser.email.trim().toLowerCase(),
        linkedUid: targetUser.uid,
        assignedSalesId: admin.uid,
        assignedSalesName: admin.name,
        balanceIdr: 0,
        totalOrders: 0,
        totalVolumeIdr: 0,
        firstOrderId: null,
        autoRegistered: false,
        notes: clip(input.notes || 'Profil dibuat otomatis saat penautan akun Google.', 500),
        active: true,
        createdBy: admin.uid,
        lastOrderAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(custRef, {
        name: cleanName,
        email: targetUser.email.trim().toLowerCase(),
        linkedUid: targetUser.uid,
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, 'users', targetUser.uid), {
      customerId: phone,
      phone,
      name: cleanName,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    let syncedOrders = 0;
    let syncedTx = 0;
    if (!created) {
      try {
        const ordersSnap = await getDocs(
          query(collection(db, 'orders'), where('customerId', '==', phone), limit(100))
        );
        const txSnap = await getDocs(
          query(collection(db, 'transactions'), where('customerId', '==', phone), limit(100))
        );
        const syncBatch = writeBatch(db);
        ordersSnap.forEach((d) => {
          if ((d.data() as OrderRecord).buyerUid !== targetUser.uid) {
            syncBatch.update(d.ref, { buyerUid: targetUser.uid, updatedAt: serverTimestamp() });
            syncedOrders++;
          }
        });
        txSnap.forEach((d) => {
          if ((d.data() as TransactionRecord).buyerUid !== targetUser.uid) {
            syncBatch.update(d.ref, { buyerUid: targetUser.uid, updatedAt: serverTimestamp() });
            syncedTx++;
          }
        });
        if (syncedOrders > 0 || syncedTx > 0) {
          await syncBatch.commit();
        }
      } catch {
        // Non-blocking
      }
    }

    await writeAudit(
      admin,
      'customer',
      created ? 'Buat & Tautkan Profil Pembeli' : 'Tautkan Akun Pembeli',
      `${targetUser.email} ditautkan ke ${cleanName} (${phone}).`,
      phone
    );
    return { customerId: phone, created, syncedOrders, syncedTx };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `customers/${phone}`);
  }
}

export async function createManualCustomer(
  admin: UserProfile,
  input: { name: string; phone: string; email?: string; notes?: string; assignedSalesId?: string },
  staffList: StaffDirectoryEntry[]
): Promise<{ customerId: string; inviteCreated: boolean }> {
  if (admin.role !== 'admin') throw new Error('Hanya Admin yang dapat menambah pembeli manual.');
  const name = clip(input.name, LIMITS.NAME_MAX);
  const phone = normalizePhone(input.phone);
  const emailLower = (input.email || '').trim().toLowerCase();
  if (!name) throw new Error('Nama pembeli wajib diisi.');
  if (!isValidNormalizedPhone(phone)) throw new Error('Nomor WhatsApp tidak valid.');
  if (emailLower && !isValidEmailFormat(emailLower)) {
    throw new Error('Format email Google pembeli tidak valid.');
  }
  if (emailLower && emailLower === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    throw new Error('Email ini sudah terdaftar sebagai Admin utama.');
  }

  const ref = doc(db, 'customers', phone);
  const existing = await getDoc(ref);
  if (existing.exists()) throw new Error('Pembeli dengan nomor WhatsApp ini sudah terdaftar.');

  const sales = input.assignedSalesId
    ? staffList.find((s) => s.uid === input.assignedSalesId)
    : undefined;

  try {
    const batch = writeBatch(db);
    batch.set(ref, {
      id: phone,
      name,
      phone,
      email: emailLower || null,
      linkedUid: null,
      assignedSalesId: sales?.uid || admin.uid,
      assignedSalesName: sales?.name || admin.name,
      balanceIdr: 0,
      totalOrders: 0,
      totalVolumeIdr: 0,
      firstOrderId: null,
      autoRegistered: false,
      notes: clip(input.notes || '', 500),
      active: true,
      createdBy: admin.uid,
      lastOrderAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    let inviteCreated = false;
    if (emailLower) {
      batch.set(doc(db, 'staffInvites', emailLower), {
        email: emailLower,
        name,
        phone,
        role: 'pembeli',
        customerId: phone,
        active: true,
        invitedBy: admin.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      inviteCreated = true;
    }
    await batch.commit();
    await writeAudit(
      admin,
      'customer',
      'Tambah Pembeli Manual',
      `${name} (${phone})${emailLower ? ` · Login: ${emailLower}` : ''}`,
      phone
    );
    return { customerId: phone, inviteCreated };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `customers/${phone}`);
  }
}

/**
 * Allows PIC / Agen (and Admin) to register a buyer (`pembeli` ONLY) into CRM
 * and optionally allowlist their Google email so the buyer can sign in.
 */
export async function registerBuyerByStaff(
  actor: UserProfile,
  input: { name: string; phone: string; email?: string; notes?: string },
  existingBuyerInvites: StaffInviteRecord[]
): Promise<{ customerId: string; customerExisted: boolean; inviteCreated: boolean }> {
  if (actor.role !== 'sales' && actor.role !== 'admin') {
    throw new Error('Hanya PIC / Agen atau Admin yang dapat mendaftarkan pembeli.');
  }
  const name = clip(input.name, LIMITS.NAME_MAX);
  const phone = normalizePhone(input.phone);
  const emailLower = (input.email || '').trim().toLowerCase();

  if (!name) throw new Error('Nama pembeli wajib diisi.');
  if (!isValidNormalizedPhone(phone)) {
    throw new Error('Nomor WhatsApp tidak valid (8-18 digit angka, contoh: 081234567890).');
  }
  if (emailLower && !isValidEmailFormat(emailLower)) {
    throw new Error('Format email Google pembeli tidak valid (contoh: nama@gmail.com).');
  }
  if (emailLower && emailLower === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    throw new Error('Email ini tidak dapat didaftarkan sebagai pembeli.');
  }

  const custRef = doc(db, 'customers', phone);
  const existingCust = await getDoc(custRef);
  const customerExisted = existingCust.exists();

  const existingInvite = emailLower
    ? existingBuyerInvites.find((i) => i.email.toLowerCase() === emailLower)
    : undefined;

  try {
    const batch = writeBatch(db);
    if (!customerExisted) {
      batch.set(custRef, {
        id: phone,
        name,
        phone,
        email: emailLower || null,
        linkedUid: null,
        assignedSalesId: actor.uid,
        assignedSalesName: actor.name,
        balanceIdr: 0,
        totalOrders: 0,
        totalVolumeIdr: 0,
        firstOrderId: null,
        autoRegistered: false,
        notes: clip(input.notes || '', 500),
        active: true,
        createdBy: actor.uid,
        lastOrderAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (emailLower || input.notes !== undefined) {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (emailLower) updates.email = emailLower;
      if (input.notes !== undefined && input.notes.trim()) updates.notes = clip(input.notes, 500);
      batch.update(custRef, updates);
    }

    let inviteCreated = false;
    if (emailLower) {
      const inviteRef = doc(db, 'staffInvites', emailLower);
      if (existingInvite) {
        batch.update(inviteRef, {
          name,
          phone,
          role: 'pembeli',
          customerId: phone,
          active: true,
          invitedBy: actor.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(inviteRef, {
          email: emailLower,
          name,
          phone,
          role: 'pembeli',
          customerId: phone,
          active: true,
          invitedBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      inviteCreated = true;
    }

    await batch.commit();
    await writeAudit(
      actor,
      'customer',
      'Tambah Pembeli oleh PIC / Agen',
      `${name} (${phone})${emailLower ? ` · Email Login: ${emailLower}` : ''}`,
      phone
    );
    return { customerId: phone, customerExisted, inviteCreated };
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    if (raw.toLowerCase().includes('permission') && emailLower) {
      throw new Error('Email tersebut mungkin sudah terdaftar oleh Admin atau PIC / Agen lain.');
    }
    handleFirestoreError(error, OperationType.WRITE, `customers/${phone}`);
  }
}

export interface UpdateCashSarInput {
  mode: 'add' | 'subtract' | 'set';
  amountSar: number;
  idrMode?: 'add' | 'subtract' | 'set';
  amountIdr?: number;
  nextKurs?: number;
  nextCostKurs?: number | null;
  note?: string;
}

export interface UpdateCashSarResult {
  previousSar: number;
  nextSar: number;
  previousIdr: number;
  nextIdr: number;
  kurs: number;
  costKurs: number | null;
}

/**
 * Atomically updates available stock balance in SAR (kept bidirectionally converted with IDR at `defaultKurs`)
 * and updates selling rate (`defaultKurs`) and cost rate (`costKurs`).
 * Admin & Investor see Saldo Modal & Saldo Harga Jual; Buyer & PIC/Agen see Kurs Hari Ini only.
 */
export async function updateCashSarAndRate(
  admin: UserProfile,
  input: UpdateCashSarInput
): Promise<UpdateCashSarResult> {
  if (admin.role !== 'admin') {
    throw new Error('Hanya Admin yang dapat memperbarui saldo dan kurs.');
  }

  const amountSar = Number(input.amountSar);
  if (!Number.isFinite(amountSar) || amountSar < 0 || amountSar > LIMITS.MAX_CASH_SAR) {
    throw new Error(`Nominal Cash SAR harus antara 0 dan ${LIMITS.MAX_CASH_SAR.toLocaleString('id-ID')} SAR.`);
  }
  if (
    (input.mode === 'add' || input.mode === 'subtract') &&
    amountSar === 0 &&
    input.nextKurs === undefined &&
    input.nextCostKurs === undefined
  ) {
    throw new Error('Masukkan nominal saldo SAR / IDR atau perbarui kurs.');
  }
  if (input.nextKurs !== undefined) {
    const k = Number(input.nextKurs);
    if (!Number.isFinite(k) || k < LIMITS.MIN_KURS || k > LIMITS.MAX_KURS) {
      throw new Error(`Kurs jual harus antara ${LIMITS.MIN_KURS} dan ${LIMITS.MAX_KURS}.`);
    }
  }
  if (input.nextCostKurs !== undefined && input.nextCostKurs !== null) {
    const ck = Number(input.nextCostKurs);
    if (!Number.isFinite(ck) || ck < LIMITS.MIN_KURS || ck > LIMITS.MAX_KURS) {
      throw new Error(`Kurs modal harus antara ${LIMITS.MIN_KURS} dan ${LIMITS.MAX_KURS}.`);
    }
  }

  const settingsRef = doc(db, 'settings', 'global');
  try {
    const res = await runTransaction(db, async (trx) => {
      const snap = await trx.get(settingsRef);
      const current = snap.exists() ? (snap.data() as GlobalSettings) : null;
      const previousKurs = Number(current?.defaultKurs ?? 4865);
      const rawPrevSar = Math.max(0, Number(current?.cashSarBalance ?? 0));
      const rawPrevIdr = Math.max(0, Number(current?.cashIdrBalance ?? 0));
      const previousSar =
        rawPrevSar > 0 ? rawPrevSar : previousKurs > 0 && rawPrevIdr > 0 ? rawPrevIdr / previousKurs : 0;
      const previousIdr = Math.round(previousSar * previousKurs);

      let nextSar = previousSar;
      if (input.mode === 'add') {
        nextSar = Number((previousSar + amountSar).toFixed(2));
      } else if (input.mode === 'subtract') {
        nextSar = Number((previousSar - amountSar).toFixed(2));
        if (nextSar < 0) {
          throw new Error(
            `Saldo tersedia tidak mencukupi (Tersedia: ${previousSar.toLocaleString('id-ID')} SAR, Pengurangan: ${amountSar.toLocaleString('id-ID')} SAR).`
          );
        }
      } else {
        nextSar = Number(amountSar.toFixed(2));
      }

      if (nextSar > LIMITS.MAX_CASH_SAR) {
        throw new Error(`Total saldo melebihi batas maksimum ${LIMITS.MAX_CASH_SAR.toLocaleString('id-ID')} SAR.`);
      }

      const resolvedKurs =
        input.nextKurs !== undefined ? Number(input.nextKurs) : previousKurs;
      const resolvedCostKurs =
        input.nextCostKurs !== undefined
          ? input.nextCostKurs === null
            ? null
            : Number(input.nextCostKurs)
          : typeof current?.costKurs === 'number'
            ? current.costKurs
            : null;

      // Always keep cashIdrBalance converted from available cashSarBalance
      const nextIdr = Math.round(nextSar * resolvedKurs);
      if (nextIdr > LIMITS.MAX_CASH_IDR) {
        throw new Error(`Nilai konversi IDR melebihi batas maksimum Rp ${LIMITS.MAX_CASH_IDR.toLocaleString('id-ID')}.`);
      }

      const payload: Record<string, unknown> = {
        commissionEnabled: Boolean(current?.commissionEnabled ?? false),
        commissionRate: Number(current?.commissionRate ?? 1),
        defaultKurs: resolvedKurs,
        costKurs: resolvedCostKurs,
        businessName: current?.businessName || 'Hamra Exchange',
        supportPhone: current?.supportPhone || '',
        cashSarBalance: nextSar,
        cashIdrBalance: nextIdr,
        cashSarUpdatedAt: serverTimestamp(),
        cashSarUpdatedBy: admin.uid,
        updatedBy: admin.uid,
        updatedAt: serverTimestamp(),
      };

      trx.set(settingsRef, payload);
      return {
        previousSar,
        nextSar,
        previousIdr,
        nextIdr,
        kurs: resolvedKurs,
        costKurs: resolvedCostKurs,
      };
    });

    const modeLabel = input.mode === 'add' ? 'Tambah' : input.mode === 'subtract' ? 'Kurangi' : 'Atur Langsung';
    const noteText = clip(input.note || '', 160);
    await writeAudit(
      admin,
      'settings',
      'Update Saldo & Kurs',
      `${modeLabel}: SAR ${res.previousSar.toLocaleString('id-ID')} → ${res.nextSar.toLocaleString('id-ID')} · Kurs Jual: Rp ${res.kurs.toLocaleString('id-ID')}/SAR${res.costKurs ? ` · Kurs Modal: Rp ${res.costKurs.toLocaleString('id-ID')}/SAR` : ''}${noteText ? ` · Catatan: ${noteText}` : ''}`,
      'global'
    );

    return res;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/global');
  }
}

export interface SendOrderMessageInput {
  channel: ChatChannel;
  text: string;
  lat?: number | null;
  lng?: number | null;
}

/**
 * Appends a real-time chat message to `orders/{orderId}/messages/{messageId}`.
 * Delivery channel is shared with the assigned courier; general channel is private from courier.
 */
export async function sendOrderMessage(
  actor: UserProfile,
  order: OrderRecord,
  input: SendOrderMessageInput
): Promise<string> {
  const cleanText = clip(input.text, LIMITS.CHAT_MESSAGE_MAX);
  if (!cleanText) {
    throw new Error('Pesan tidak boleh kosong.');
  }
  const channel: ChatChannel = actor.role === 'pengirim' ? 'delivery' : input.channel;
  const hasValidCoords =
    typeof input.lat === 'number' &&
    typeof input.lng === 'number' &&
    Number.isFinite(input.lat) &&
    Number.isFinite(input.lng) &&
    input.lat >= -90 &&
    input.lat <= 90 &&
    input.lng >= -180 &&
    input.lng <= 180;

  const messageId = makeId('MSG');
  const payload = {
    id: messageId,
    orderId: order.id,
    channel,
    text: cleanText,
    senderUid: actor.uid,
    senderName: clip(actor.name || 'Pengguna', LIMITS.NAME_MAX),
    senderRole: actor.role,
    lat: hasValidCoords ? Number(input.lat!.toFixed(6)) : null,
    lng: hasValidCoords ? Number(input.lng!.toFixed(6)) : null,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'orders', order.id, 'messages', messageId), payload);
    return messageId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `orders/${order.id}/messages/${messageId}`);
  }
}

export interface CourierLocationUpdateInput {
  lat: number;
  lng: number;
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
  note?: string;
  isSharing: boolean;
}

/**
 * Publishes or updates the courier's live GPS location for a single active order.
 * Only called after explicit user consent via the Start Live Location button.
 */
export async function upsertCourierLocation(
  actor: UserProfile,
  order: OrderRecord,
  input: CourierLocationUpdateInput
): Promise<void> {
  if (actor.role !== 'pengirim' && actor.role !== 'admin') {
    throw new Error('Hanya Pengirim (Kurir) yang ditugaskan atau Admin yang dapat memperbarui lokasi.');
  }
  if (actor.role === 'pengirim' && order.senderId !== actor.uid) {
    throw new Error('Pesanan ini tidak ditugaskan kepada Anda.');
  }
  if (
    !Number.isFinite(input.lat) ||
    !Number.isFinite(input.lng) ||
    input.lat < -90 ||
    input.lat > 90 ||
    input.lng < -180 ||
    input.lng > 180
  ) {
    throw new Error('Koordinat GPS tidak valid.');
  }

  const locRef = doc(db, 'courierLocations', order.id);
  const safeAccuracy =
    typeof input.accuracy === 'number' && Number.isFinite(input.accuracy) && input.accuracy >= 0
      ? Math.min(100000, Math.round(input.accuracy))
      : null;
  const safeHeading =
    typeof input.heading === 'number' && Number.isFinite(input.heading) && input.heading >= 0 && input.heading <= 360
      ? Number(input.heading.toFixed(1))
      : null;
  const safeSpeed =
    typeof input.speed === 'number' && Number.isFinite(input.speed) && input.speed >= 0
      ? Math.min(200, Number(input.speed.toFixed(2)))
      : null;
  const safeNote = clip(input.note || (input.isSharing ? 'Sedang dalam perjalanan pengantaran' : 'Berbagi lokasi dihentikan'), LIMITS.LOCATION_NOTE_MAX);

  try {
    const existing = await getDoc(locRef);
    if (existing.exists()) {
      await updateDoc(locRef, {
        senderName: clip(actor.name || order.senderName || 'Pengirim', LIMITS.NAME_MAX),
        lat: Number(input.lat.toFixed(6)),
        lng: Number(input.lng.toFixed(6)),
        accuracy: safeAccuracy,
        heading: safeHeading,
        speed: safeSpeed,
        note: safeNote,
        destinationText: clip(order.tujuan || '', LIMITS.TUJUAN_MAX),
        isSharing: Boolean(input.isSharing),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(locRef, {
        orderId: order.id,
        senderId: actor.role === 'pengirim' ? actor.uid : (order.senderId || actor.uid),
        senderName: clip(
          actor.role === 'pengirim' ? actor.name : (order.senderName || actor.name || 'Pengirim'),
          LIMITS.NAME_MAX
        ),
        buyerUid: order.buyerUid || null,
        salesId: order.salesId || 'unassigned',
        lat: Number(input.lat.toFixed(6)),
        lng: Number(input.lng.toFixed(6)),
        accuracy: safeAccuracy,
        heading: safeHeading,
        speed: safeSpeed,
        note: safeNote,
        destinationText: clip(order.tujuan || '', LIMITS.TUJUAN_MAX),
        isSharing: Boolean(input.isSharing),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `courierLocations/${order.id}`);
  }
}

export async function stopCourierLocationSharing(
  actor: UserProfile,
  order: OrderRecord,
  note = 'Berbagi lokasi dihentikan oleh kurir'
): Promise<void> {
  if (actor.role !== 'pengirim' && actor.role !== 'admin') {
    throw new Error('Hanya Pengirim (Kurir) yang ditugaskan atau Admin yang dapat menghentikan lokasi.');
  }
  if (actor.role === 'pengirim' && order.senderId !== actor.uid) {
    throw new Error('Pesanan ini tidak ditugaskan kepada Anda.');
  }
  const locRef = doc(db, 'courierLocations', order.id);
  try {
    const snap = await getDoc(locRef);
    if (!snap.exists()) return;
    await updateDoc(locRef, {
      isSharing: false,
      note: clip(note, LIMITS.LOCATION_NOTE_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `courierLocations/${order.id}`);
  }
}
