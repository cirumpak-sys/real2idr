import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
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
