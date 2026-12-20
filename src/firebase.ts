import { deleteApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDocFromServer, initializeFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  { experimentalForceLongPolling: true },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function extractFriendlyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed?.error) {
      if (
        parsed.error.toLowerCase().includes('client is offline') ||
        parsed.error.toLowerCase().includes('could not reach cloud firestore') ||
        parsed.error.toLowerCase().includes('unavailable')
      ) {
        return 'Tidak dapat terhubung ke server database. Periksa koneksi internet Anda (matikan VPN/adblock bila perlu), lalu tekan Coba Hubungkan Ulang.';
      }
      if (parsed.error.toLowerCase().includes('quota exceeded')) {
        return 'Kuota harian database tercapai. Silakan coba kembali besok atau tingkatkan paket database.';
      }
      if (parsed.error.toLowerCase().includes('permission')) {
        const target = parsed.path ? ` (${parsed.operationType || 'akses'} ${parsed.path})` : '';
        return `Akses ditolak oleh aturan keamanan database${target}. Pastikan akun Anda memiliki izin yang sesuai.`;
      }
      return parsed.error;
    }
  } catch {
    // plain message
  }
  if (
    raw.toLowerCase().includes('client is offline') ||
    raw.toLowerCase().includes('could not reach cloud firestore')
  ) {
    return 'Tidak dapat terhubung ke server database. Periksa koneksi internet Anda (matikan VPN/adblock bila perlu), lalu coba muat ulang.';
  }
  if (raw.toLowerCase().includes('popup-closed-by-user')) {
    return 'Proses masuk dibatalkan.';
  }
  if (raw.toLowerCase().includes('popup-blocked')) {
    return 'Popup masuk diblokir browser. Izinkan popup atau buka aplikasi di Chrome / Safari lalu coba lagi.';
  }
  if (raw.toLowerCase().includes('operation-not-supported-in-this-environment')) {
    return 'Browser ini tidak mendukung login Google langsung. Silakan buka di Chrome atau Safari.';
  }
  if (raw.toLowerCase().includes('network-request-failed')) {
    return 'Koneksi internet terputus. Periksa jaringan Anda lalu coba lagi.';
  }
  if (raw.toLowerCase().includes('unauthorized-domain')) {
    return 'Domain aplikasi belum diizinkan pada pengaturan autentikasi.';
  }
  if (raw.toLowerCase().includes('db_timeout') || raw.toLowerCase().includes('auth/internal-error')) {
    return 'Sesi browser sedang sibuk (DB_TIMEOUT). Tutup tab Hamra Exchange lain yang terbuka, muat ulang halaman, lalu coba masuk kembali.';
  }
  if (raw.toLowerCase().includes('invalid-credential') || raw.toLowerCase().includes('wrong-password')) {
    return 'Email atau kata sandi tidak sesuai. Periksa kembali atau gunakan Lupa Password.';
  }
  if (raw.toLowerCase().includes('user-not-found')) {
    return 'Email ini belum terdaftar. Jika Anda pembeli baru, silakan pilih Daftar Akun Pembeli.';
  }
  if (raw.toLowerCase().includes('email-already-in-use')) {
    return 'Email ini sudah terdaftar. Silakan langsung masuk atau gunakan Lupa Password.';
  }
  if (raw.toLowerCase().includes('weak-password')) {
    return 'Kata sandi terlalu lemah. Gunakan minimal 6 karakter.';
  }
  if (raw.toLowerCase().includes('invalid-email')) {
    return 'Format alamat email tidak valid.';
  }
  if (raw.toLowerCase().includes('too-many-requests')) {
    return 'Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.';
  }
  if (raw.toLowerCase().includes('operation-not-allowed')) {
    return 'Metode login Email & Password belum diaktifkan di Firebase Console (Authentication → Sign-in method → Email/Password).';
  }
  if (raw.toLowerCase().includes('user-disabled')) {
    return 'Akun ini sedang dinonaktifkan. Hubungi Admin untuk bantuan.';
  }
  if (raw.toLowerCase().includes('quota exceeded')) {
    return 'Kuota harian database tercapai.';
  }
  return raw || 'Terjadi kesalahan. Silakan coba kembali.';
}

export async function signInWithGoogle(loginHint?: string) {
  const cleanHint = (loginHint || '').trim().toLowerCase();
  const provider = new GoogleAuthProvider();
  const params: Record<string, string> = { prompt: 'select_account' };
  if (cleanHint && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanHint)) {
    params.login_hint = cleanHint;
  }
  provider.setCustomParameters(params);
  return signInWithPopup(auth, provider);
}

export async function signInWithEmailPassword(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
}

export async function registerBuyerAuth(name: string, email: string, password: string) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  const cleanName = name.trim();
  if (cleanName) {
    await updateProfile(cred.user, { displayName: cleanName });
  }
  await sendEmailVerification(cred.user).catch(() => {
    // User can resend from the verification screen
  });
  return cred.user;
}

export async function resetPasswordEmail(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) throw new Error('Tidak ada sesi aktif.');
  await sendEmailVerification(auth.currentUser);
}

/**
 * Creates a Firebase Auth Email/Password user using a temporary secondary app instance
 * so the currently logged-in Admin is never signed out.
 */
export async function createAuthUserAsAdmin(
  name: string,
  email: string,
  password: string
): Promise<{ uid: string; email: string }> {
  const appName = 'hamra-admin-user-creator';
  const existing = getApps().find((a) => a.name === appName);
  if (existing) {
    await deleteApp(existing).catch(() => {});
  }
  const secondaryApp = initializeApp(firebaseConfig, appName);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      email.trim().toLowerCase(),
      password
    );
    const cleanName = name.trim();
    if (cleanName) {
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
    }
    await sendEmailVerification(cred.user).catch(() => {});
    const uid = cred.user.uid;
    const normalizedEmail = (cred.user.email || email).trim().toLowerCase();
    await signOut(secondaryAuth).catch(() => {});
    return { uid, email: normalizedEmail };
  } finally {
    await deleteApp(secondaryApp).catch(() => {});
  }
}

export async function signOutUser() {
  return signOut(auth);
}

let connectionChecked = false;
export async function testConnection(): Promise<void> {
  if (connectionChecked) return;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
