import type { Timestamp } from 'firebase/firestore';
import { LIMITS, type CurrencyCode, type OrderRecord } from '../types';

export function fmtNum(n: number | undefined | null): string {
  return Number(n || 0).toLocaleString('id-ID');
}

export function fmtIDR(n: number | undefined | null): string {
  return 'Rp ' + Math.round(Number(n || 0)).toLocaleString('id-ID');
}

export function fmtSAR(n: number | undefined | null): string {
  return (
    Number(n || 0).toLocaleString('id-ID', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + ' SAR'
  );
}

export function toMillis(t: Timestamp | number | null | undefined): number {
  if (!t) return 0;
  if (typeof t === 'number') return t;
  if (typeof t.toMillis === 'function') return t.toMillis();
  return 0;
}

export function fmtDT(t: Timestamp | number | null | undefined): string {
  const ms = toMillis(t);
  if (!ms) return '—';
  return new Date(ms).toLocaleString('id-ID', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export function todayStr(): string {
  const d = new Date();
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function normalizePhone(raw: string | undefined | null): string {
  let p = String(raw || '').replace(/[^0-9]/g, '');
  if (p.startsWith('00')) p = p.slice(2);
  if (p.startsWith('0')) p = '62' + p.slice(1);
  return p.slice(0, LIMITS.PHONE_MAX);
}

export function isValidNormalizedPhone(p: string): boolean {
  return /^[0-9]{8,18}$/.test(p);
}

export function computeEquivalent(nominal: number, currency: CurrencyCode, kurs: number) {
  const safeNominal = Number(nominal) || 0;
  const safeKurs = Number(kurs) || 0;
  if (safeNominal <= 0 || safeKurs <= 0) return { idr: 0, sar: 0 };
  if (currency === 'IDR') {
    return {
      idr: Math.round(safeNominal),
      sar: Math.max(0.01, Number((safeNominal / safeKurs).toFixed(2))),
    };
  }
  return {
    idr: Math.max(1, Math.round(safeNominal * safeKurs)),
    sar: Number(safeNominal.toFixed(2)),
  };
}

/**
 * Safe WhatsApp link generator — strictly allows digits-only target and https://wa.me scheme.
 */
export function waLink(phone: string | undefined | null, message: string): string | null {
  const p = normalizePhone(phone);
  if (!isValidNormalizedPhone(p)) return null;
  return `https://wa.me/${p}?text=${encodeURIComponent(message)}`;
}

/**
 * Opens wa.me to the support/Admin WhatsApp number when configured,
 * or falls back to the generic wa.me share composer so users can always send a message.
 */
export function supportWaLink(phone: string | undefined | null, message: string): string {
  return waLink(phone, message) || `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function buildLoginInviteMessage(
  name: string,
  email: string,
  roleLabel: string,
  appUrl: string,
  initialPassword?: string
): string {
  const lines = [
    'BISMILLAH',
    `Halo ${name},`,
    `Akun *${roleLabel}* Anda di *Hamra Exchange* telah dibuat.`,
    `Email: ${email}`,
  ];
  if (initialPassword) {
    lines.push(`Password awal: ${initialPassword}`);
  }
  lines.push(
    '',
    'Langkah masuk:',
    '1. Buka tautan verifikasi yang kami kirim ke email Anda (cek juga folder Spam).',
    `2. Masuk ke aplikasi: ${appUrl}`,
    initialPassword
      ? '3. Gunakan Email & Password di atas (Anda dapat mengubah password via Lupa Password).'
      : '3. Masuk menggunakan Email tersebut.',
    '',
    'Jika mengalami kendala saat masuk, silakan balas pesan ini.'
  );
  return lines.join('\n');
}

export function buildUnregisteredWaMessage(email?: string): string {
  return [
    'Halo Admin / PIC / Agen Hamra Exchange,',
    email
      ? `Saya mengalami kendala masuk dengan email *${email}*.`
      : 'Saya membutuhkan bantuan untuk akun aplikasi Hamra Exchange.',
    'Mohon bantuannya. Terima kasih.',
  ].join('\n');
}

export function buildCashSarUpdateMessage(
  balanceSar: number,
  kurs: number,
  updatedAtLabel: string,
  businessName = 'Hamra Exchange'
): string {
  const idrEq = Math.round(Math.max(0, Number(balanceSar || 0)) * Math.max(0, Number(kurs || 0)));
  return [
    `UPDATE CASH SAR & RATE — *${businessName.toUpperCase()}*`,
    '-------------',
    `Saldo Cash SAR Tersedia: *${fmtSAR(balanceSar)}*`,
    `Rate / Kurs Aktif: *${fmtIDR(kurs)} / 1 SAR*`,
    balanceSar > 0 ? `Estimasi Setara IDR: ${fmtIDR(idrEq)}` : 'Status: Silakan konfirmasi ketersediaan stok',
    `Diperbarui: ${updatedAtLabel}`,
    '-------------',
    'Untuk pemesanan atau konfirmasi, silakan balas pesan ini.',
  ].join('\n');
}

export function buildAdminOrderNotification(o: OrderRecord): string {
  const eqText = o.currency === 'SAR' ? fmtIDR(o.equivalentIdr) : fmtSAR(o.equivalentSar);
  const recipientLine =
    o.recipientName && o.recipientName !== o.customerName
      ? `Penerima: ${o.recipientName}${o.recipientPhone ? ` (${o.recipientPhone})` : ''}`
      : null;
  const mapsLine =
    o.destinationMapsUrl || (typeof o.destinationLat === 'number' && typeof o.destinationLng === 'number')
      ? `Titik Maps: ${o.destinationMapsUrl || `https://www.google.com/maps/search/?api=1&query=${o.destinationLat},${o.destinationLng}`}`
      : null;
  return [
    'LAPORAN PESANAN (PIC / AGEN)',
    `No. Order: ${o.id}`,
    `TGL: ${o.date}`,
    `Pembeli: ${o.customerName} (${o.buyerPhone})`,
    ...(recipientLine ? [recipientLine] : []),
    `Nominal: ${fmtNum(o.nominal)} ${o.currency} (≈ ${eqText})`,
    `Kurs: ${fmtNum(o.kurs)} / SAR`,
    `Tujuan: ${o.tujuan || '-'}`,
    ...(mapsLine ? [mapsLine] : []),
    `Status Transfer: ${o.statusTransfer}`,
    `PIC / Agen: ${o.salesName}`,
    `Keterangan: ${o.keterangan || '-'}`,
    '-------------',
    'Mohon ditinjau dan diproses oleh Admin.',
  ].join('\n');
}

export function buildBuyerMessage(o: OrderRecord): string {
  const eqText = o.currency === 'SAR' ? fmtIDR(o.equivalentIdr) : fmtSAR(o.equivalentSar);
  const verifiedPaid = Math.max(0, Number(o.verifiedPaidIdr || 0));
  const payText =
    o.paymentStatus === 'verified'
      ? 'Pembayaran Terverifikasi'
      : o.paymentStatus === 'paid_balance'
        ? 'Pembayaran Lunas (Saldo)'
        : o.paymentStatus === 'refunded'
          ? 'Dana Dikembalikan (Refund)'
          : verifiedPaid > 0
            ? `Terverifikasi Sebagian (${fmtIDR(verifiedPaid)} / ${fmtIDR(o.equivalentIdr)})`
            : 'Menunggu Pembayaran';
  const recipientLine =
    o.recipientName && o.recipientName !== o.customerName
      ? `Penerima: ${o.recipientName}${o.recipientPhone ? ` (${o.recipientPhone})` : ''}`
      : null;
  const mapsLine =
    o.destinationMapsUrl || (typeof o.destinationLat === 'number' && typeof o.destinationLng === 'number')
      ? `Titik Maps: ${o.destinationMapsUrl || `https://www.google.com/maps/search/?api=1&query=${o.destinationLat},${o.destinationLng}`}`
      : null;
  const bankLines =
    o.assignedPaymentBanks && o.assignedPaymentBanks.length > 0 && o.paymentStatus !== 'verified' && o.paymentStatus !== 'paid_balance'
      ? [
          '',
          `Rekening Pembayaran (${o.assignedPaymentBanks.length > 1 ? 'Multi-Rekening' : 'Transfer'}):`,
          ...o.assignedPaymentBanks.map(
            (b, idx) => `${idx + 1}. ${b.bankName} ${b.bankAccount} a.n ${b.bankHolder} — ${fmtIDR(b.amount)}`
          ),
        ]
      : [];
  return [
    'BISMILLAH',
    `No. Order: ${o.id}`,
    `TGL: ${o.date}`,
    `Customer: ${o.customerName}`,
    ...(recipientLine ? [recipientLine] : []),
    `Nominal: ${fmtNum(o.nominal)} ${o.currency} (≈ ${eqText})`,
    `Tujuan: ${o.tujuan || '-'}`,
    ...(mapsLine ? [mapsLine] : []),
    `Reservasi: ${o.reservasi || '-'}`,
    `Kurs: ${fmtNum(o.kurs)} / SAR`,
    `Ongkir: ${o.ongkir || '-'}`,
    `Status Transfer: ${o.statusTransfer}`,
    `Pembayaran: ${payText}`,
    `PIC / Agen: ${o.salesName}`,
    `Keterangan: ${o.keterangan || '-'}`,
    ...bankLines,
    '-------------',
  ].join('\n');
}

export function buildPaymentBanksMessage(o: OrderRecord, businessName = 'Hamra Exchange'): string {
  const verifiedPaid = Math.max(0, Number(o.verifiedPaidIdr || 0));
  const remaining = Math.max(0, Number(o.equivalentIdr || 0) - verifiedPaid);
  const banks = o.assignedPaymentBanks || [];
  return [
    `INSTRUKSI PEMBAYARAN — *${businessName.toUpperCase()}*`,
    `No. Order: *${o.id}*`,
    `Pembeli: ${o.customerName}`,
    `Total Tagihan: *${fmtIDR(o.equivalentIdr)}* (${fmtNum(o.nominal)} ${o.currency})`,
    ...(verifiedPaid > 0 ? [`Sudah Terverifikasi: ${fmtIDR(verifiedPaid)}`, `Sisa Pembayaran: *${fmtIDR(remaining)}*`] : []),
    '',
    banks.length > 1
      ? `Silakan transfer ke *${banks.length} rekening berikut* (multi-rekening untuk menghindari limit transfer):`
      : 'Silakan transfer ke rekening berikut:',
    ...banks.map(
      (b, i) => `${i + 1}. *${b.bankName}* — \`${b.bankAccount}\`\n   a.n ${b.bankHolder}\n   Nominal: *${fmtIDR(b.amount)}*`
    ),
    ...(o.paymentInstructionNote ? ['', `Catatan: ${o.paymentInstructionNote}`] : []),
    '',
    'Setelah transfer, silakan unggah bukti transfer di halaman pesanan aplikasi agar status segera berubah menjadi *Pembayaran Terverifikasi*.',
  ].join('\n');
}

export function buildBuyerReply(o: OrderRecord): string {
  return [
    'KONFIRMASI PESANAN',
    `No. Order: ${o.id}`,
    `TGL: ${o.date}`,
    `Customer: ${o.customerName}`,
    `Nominal: ${fmtNum(o.nominal)} ${o.currency}`,
    `Kurs: ${fmtNum(o.kurs)} / SAR`,
    `Tujuan: ${o.tujuan || '-'}`,
    `Status Transfer: ${o.statusTransfer}`,
    `PIC / Agen: ${o.salesName}`,
    '-------------',
    'Saya konfirmasi detail pesanan di atas. Mohon segera diproses.',
  ].join('\n');
}

export function buildSenderMessage(o: OrderRecord): string {
  const recipientName = o.recipientName || o.customerName;
  const recipientPhone = o.recipientPhone || o.buyerPhone;
  const mapsLine =
    o.destinationMapsUrl || (typeof o.destinationLat === 'number' && typeof o.destinationLng === 'number')
      ? `Titik Maps: ${o.destinationMapsUrl || `https://www.google.com/maps/dir/?api=1&destination=${o.destinationLat},${o.destinationLng}`}`
      : null;
  return [
    'TUGAS PENGIRIMAN',
    `No. Order: ${o.id}`,
    `TGL: ${o.date}`,
    `Penerima: ${recipientName}${recipientPhone ? ` (${recipientPhone})` : ''}`,
    `Jumlah Pesanan: ${fmtNum(o.nominal)} ${o.currency}`,
    `Tempat Pengantaran: ${o.tujuan || '-'}`,
    ...(mapsLine ? [mapsLine] : []),
    ...(o.reservasi ? [`Reservasi: ${o.reservasi}`] : []),
    ...(o.ongkir ? [`Ongkir: ${o.ongkir}`] : []),
    ...(o.keterangan ? [`Catatan: ${o.keterangan}`] : []),
    '-------------',
    'Mohon unggah bukti penyerahan di aplikasi setelah pengiriman selesai.',
  ].join('\n');
}

export function buildSenderReply(o: OrderRecord): string {
  const recipientName = o.recipientName || o.customerName;
  return [
    'KONFIRMASI PENGIRIMAN',
    `No. Order: ${o.id}`,
    `TGL: ${o.date}`,
    `Penerima: ${recipientName}`,
    `Nominal: ${fmtNum(o.nominal)} ${o.currency}`,
    `Tujuan: ${o.tujuan || '-'}`,
    '-------------',
    'Pengiriman telah selesai dan bukti penyerahan sudah diunggah. Mohon diverifikasi.',
  ].join('\n');
}

export function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
      ? Array.from(crypto.getRandomValues(new Uint8Array(4)))
          .map((b) => b.toString(36).padStart(2, '0'))
          .join('')
          .toUpperCase()
          .slice(0, 6)
      : Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export function safeDataUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url)) return url;
  return null;
}

/**
 * Re-encodes uploaded image onto canvas as JPEG/WebP, stripping EXIF/metadata
 * and blocking SVG/HTML XSS payloads while keeping Firestore payload compact.
 */
export async function compressImageSecure(file: File): Promise<{ dataUrl: string; mimeType: 'image/jpeg' }> {
  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type.toLowerCase())) {
    throw new Error('Hanya file gambar JPG, PNG, atau WebP yang diperbolehkan.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Ukuran file maksimal 5 MB.');
  }

  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('File bukan gambar valid.'));
    el.src = rawUrl;
  });

  const maxDims = [720, 560, 440, 340];
  const qualities = [0.68, 0.56, 0.45, 0.36];

  for (let i = 0; i < maxDims.length; i++) {
    const maxDim = maxDims[i];
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser tidak mendukung kompresi gambar.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', qualities[i]);
    if (dataUrl.length <= LIMITS.PROOF_DATA_URL_MAX) {
      return { dataUrl, mimeType: 'image/jpeg' };
    }
  }

  throw new Error('Gambar terlalu kompleks untuk dikompres. Gunakan foto lebih kecil.');
}
