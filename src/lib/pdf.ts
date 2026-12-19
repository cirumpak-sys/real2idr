import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  ROLE_LABEL,
  STATUS_META,
  TX_STATUS_META,
  TX_TYPE_META,
  type AuditLogRecord,
  type CustomerRecord,
  type OrderRecord,
  type TransactionRecord,
  type UserProfile,
} from '../types';
import { fmtDT, fmtIDR, fmtNum, fmtSAR } from './format';
import { HAMRA_LOGO_SRC } from '../components/BrandLogo';

interface LoadedLogo {
  dataUrl: string;
  ratio: number; // width / height
}

let cachedLogo: LoadedLogo | null = null;
let logoLoadPromise: Promise<LoadedLogo | null> | null = null;

/**
 * Loads and downscales the attached Hamra Exchange logo once onto a white canvas
 * so every generated PDF stays crisp, compact, and fast.
 */
async function getLogoForPdf(): Promise<LoadedLogo | null> {
  if (cachedLogo) return cachedLogo;
  if (logoLoadPromise) return logoLoadPromise;

  logoLoadPromise = new Promise<LoadedLogo | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const maxDim = 360;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
        cachedLogo = { dataUrl, ratio: w / h };
        resolve(cachedLogo);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = HAMRA_LOGO_SRC;
  });

  return logoLoadPromise;
}

const SLATE_900: [number, number, number] = [15, 23, 42];
const SLATE_600: [number, number, number] = [71, 85, 105];
const SLATE_500: [number, number, number] = [100, 116, 139];
const SLATE_200: [number, number, number] = [226, 232, 240];
const GOLD: [number, number, number] = [184, 134, 11];
const EMERALD: [number, number, number] = [5, 150, 105];

function safeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
}

function nowPrintLabel(): string {
  return new Date().toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function paymentStatusText(status: OrderRecord['paymentStatus']): string {
  if (status === 'paid_balance') return 'Lunas via Saldo';
  if (status === 'refunded') return 'Dana Dikembalikan (Refund)';
  return 'Belum Potong Saldo';
}

function getLastAutoTableY(doc: jsPDF, fallback: number): number {
  const maybe = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return maybe?.finalY ?? fallback;
}

async function createBrandedDoc(
  title: string,
  subtitle: string,
  businessName = 'Hamra Exchange',
  orientation: 'portrait' | 'landscape' = 'portrait'
): Promise<{ doc: jsPDF; startY: number }> {
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const logo = await getLogoForPdf();

  let textX = marginX;
  if (logo) {
    const logoH = 22;
    const logoW = logoH * logo.ratio;
    doc.addImage(logo.dataUrl, 'JPEG', marginX, 10, logoW, logoH);
    textX = marginX + logoW + 6;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...SLATE_900);
  doc.text(businessName.toUpperCase(), textX, 16);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...GOLD);
  doc.text(title, textX, 22);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_600);
  doc.text(subtitle, textX, 27);

  // Right metadata
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_500);
  doc.text(`Dicetak: ${nowPrintLabel()}`, pageW - marginX, 16, { align: 'right' });
  doc.text('IDR / SAR Exchange', pageW - marginX, 21, { align: 'right' });

  // Gold & slate divider line
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.7);
  doc.line(marginX, 35, pageW - marginX, 35);
  doc.setDrawColor(...SLATE_200);
  doc.setLineWidth(0.2);
  doc.line(marginX, 36.2, pageW - marginX, 36.2);

  return { doc, startY: 42 };
}

function addFooters(doc: jsPDF, businessName = 'Hamra Exchange') {
  const totalPages = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...SLATE_200);
    doc.setLineWidth(0.2);
    doc.line(14, pageH - 12, pageW - 14, pageH - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_500);
    doc.text(`${businessName} - Dokumen Resmi Sistem (IDR / SAR)`, 14, pageH - 7.5);
    doc.text(`Halaman ${i} dari ${totalPages}`, pageW - 14, pageH - 7.5, { align: 'right' });
  }
}

function drawSummaryBoxes(
  doc: jsPDF,
  startY: number,
  items: { label: string; value: string; accent?: [number, number, number] }[]
): number {
  const pageW = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const gap = 3;
  const boxW = (pageW - marginX * 2 - gap * (items.length - 1)) / items.length;
  const boxH = 16;

  items.forEach((item, idx) => {
    const x = marginX + idx * (boxW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(...SLATE_200);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, startY, boxW, boxH, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_500);
    doc.text(item.label, x + 3, startY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...(item.accent || SLATE_900));
    doc.text(item.value, x + 3, startY + 12.2, { maxWidth: boxW - 6 });
  });

  return startY + boxH + 6;
}

/**
 * 1. Single Order PDF:
 *    - 'nota' for Pembeli / PIC / Agen / Admin
 *    - 'surat_jalan' for Pengirim / Admin
 */
export async function exportOrderPdf(
  order: OrderRecord,
  mode: 'nota' | 'surat_jalan' = 'nota',
  businessName = 'Hamra Exchange'
): Promise<void> {
  const isDelivery = mode === 'surat_jalan';
  const title = isDelivery ? 'SURAT JALAN / TUGAS PENGIRIMAN' : 'NOTA PESANAN PENUKARAN';
  const subtitle = `No. Order: ${order.id}  |  Tanggal: ${order.date}  |  Status: ${STATUS_META[order.status].label}`;
  const { doc, startY } = await createBrandedDoc(title, subtitle, businessName, 'portrait');

  const eqText = order.currency === 'SAR' ? fmtIDR(order.equivalentIdr) : fmtSAR(order.equivalentSar);
  let y = isDelivery
    ? drawSummaryBoxes(doc, startY, [
        { label: 'Jumlah Pesanan', value: `${fmtNum(order.nominal)} ${order.currency}` },
        { label: 'Tempat Pengantaran', value: order.tujuan || '-', accent: SLATE_900 },
        { label: 'Status', value: STATUS_META[order.status].label, accent: EMERALD },
      ])
    : drawSummaryBoxes(doc, startY, [
        { label: 'Nominal Pesanan', value: `${fmtNum(order.nominal)} ${order.currency}` },
        { label: 'Nilai Konversi', value: eqText, accent: EMERALD },
        { label: 'Kurs Aktif (IDR/SAR)', value: fmtIDR(order.kurs) },
      ]);

  const rows: [string, string][] = isDelivery
    ? [
        ['No. Order', order.id],
        ['Tanggal Order', order.date],
        ['Status Pengiriman', STATUS_META[order.status].label],
        ['Nama Penerima', order.customerName],
        ['Jumlah Pesanan', `${fmtNum(order.nominal)} ${order.currency}`],
        ['Tempat Pengantaran', order.tujuan || '-'],
        ['Reservasi', order.reservasi || '-'],
        ['Ongkir', order.ongkir || '-'],
        ['Pengirim / Kurir', order.senderName || 'Belum ditugaskan'],
        ['Bukti Penyerahan', order.hasSenderProof ? 'Sudah diunggah di sistem' : 'Belum diunggah'],
        ['Catatan Pengiriman', order.keterangan || '-'],
      ]
    : [
        ['No. Order', order.id],
        ['Tanggal Order', order.date],
        ['Status Pesanan', STATUS_META[order.status].label],
        ['Nama Pembeli / Penerima', order.customerName],
        ['No. WhatsApp Pembeli', order.buyerPhone],
        ['Nominal & Mata Uang', `${fmtNum(order.nominal)} ${order.currency}`],
        ['Estimasi Konversi', eqText],
        ['Kurs', `Rp ${fmtNum(order.kurs)} / 1 SAR`],
        ['Status Transfer', order.statusTransfer.toUpperCase()],
        ['Status Pembayaran', paymentStatusText(order.paymentStatus)],
        ...(order.isTermDeposit
          ? [
              [
                'Deposit Berjangka',
                `Aktif · DP ${fmtIDR(order.termDepositAmountIdr || 0)}${order.termDepositDueDate ? ` · Jatuh tempo ${order.termDepositDueDate}` : ''}${order.termDepositNote ? ` · ${order.termDepositNote}` : ''}`,
              ] as [string, string],
            ]
          : []),
        ['Tujuan Pengiriman', order.tujuan || '-'],
        ['Reservasi', order.reservasi || '-'],
        ['Ongkir', order.ongkir || '-'],
        ['PIC / Agen Penanggung Jawab', `${order.salesName}${order.salesPhone ? ` (${order.salesPhone})` : ''}`],
        ['Pengirim / Kurir', order.senderName ? `${order.senderName}${order.senderPhone ? ` (${order.senderPhone})` : ''}` : 'Belum ditugaskan'],
        ['Bukti Penyerahan', order.hasSenderProof ? 'Sudah diunggah di sistem' : 'Belum diunggah'],
        ['Keterangan Tambahan', order.keterangan || '-'],
      ];

  autoTable(doc, {
    startY: y,
    head: [['Informasi', 'Detail']],
    body: rows,
    theme: 'grid',
    margin: { left: 14, right: 14 },
    headStyles: { fillColor: SLATE_900, textColor: [255, 255, 255], fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: SLATE_900, cellPadding: 3 },
    columnStyles: {
      0: { cellWidth: 58, fontStyle: 'bold', textColor: SLATE_600, fillColor: [248, 250, 252] },
      1: { cellWidth: 'auto' },
    },
  });

  y = getLastAutoTableY(doc, y + 90) + 12;

  if (y > 235) {
    doc.addPage();
    y = 25;
  }

  // Signature area
  const sigLabels = isDelivery
    ? ['Admin / Penugas', 'Pengirim / Kurir', 'Penerima']
    : ['Hormat Kami (Admin)', 'PIC / Agen', 'Pembeli'];
  const pageW = doc.internal.pageSize.getWidth();
  const colW = (pageW - 28) / 3;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_600);
  sigLabels.forEach((lbl, idx) => {
    const cx = 14 + colW * idx + colW / 2;
    doc.text(lbl, cx, y, { align: 'center' });
    doc.setDrawColor(...SLATE_500);
    doc.setLineWidth(0.25);
    doc.line(cx - 22, y + 22, cx + 22, y + 22);
    doc.setFontSize(7.5);
    doc.text('( .............................. )', cx, y + 26.5, { align: 'center' });
    doc.setFontSize(8.5);
  });

  addFooters(doc, businessName);
  const prefix = isDelivery ? 'Surat_Jalan' : 'Nota_Order';
  doc.save(`${prefix}_${safeFilename(order.id)}.pdf`);
}

function formatTxBankSummary(tx: TransactionRecord): string {
  if (tx.bankSplits && tx.bankSplits.length > 1) {
    return tx.bankSplits
      .map((s) => `${s.bankName} - ${s.bankAccount} a.n ${s.bankHolder} (${fmtIDR(s.amount)})`)
      .join('\n');
  }
  if (tx.bankSnapshot) {
    return `${tx.bankSnapshot.bankName} - ${tx.bankSnapshot.bankAccount} (a.n ${tx.bankSnapshot.bankHolder})`;
  }
  return '-';
}

function formatTxBankInline(tx: TransactionRecord): string {
  if (tx.bankSplits && tx.bankSplits.length > 1) {
    return tx.bankSplits
      .map((s) => `${s.bankName} ${s.bankAccount} (${fmtIDR(s.amount)})`)
      .join(' + ');
  }
  if (tx.bankSnapshot) {
    return `${tx.bankSnapshot.bankName} ${tx.bankSnapshot.bankAccount}`;
  }
  return '';
}

/**
 * 2. Single Transaction / Deposit Receipt PDF (Pembeli & Admin)
 */
export async function exportTransactionReceiptPdf(
  tx: TransactionRecord,
  businessName = 'Hamra Exchange'
): Promise<void> {
  const { doc, startY } = await createBrandedDoc(
    'BUKTI TRANSAKSI / DEPOSIT',
    `ID Transaksi: ${tx.id}  |  Status: ${TX_STATUS_META[tx.status].label}`,
    businessName,
    'portrait'
  );

  const isCredit = tx.direction === 'credit';
  let y = drawSummaryBoxes(doc, startY, [
    { label: 'Jenis Transaksi', value: TX_TYPE_META[tx.type].label },
    {
      label: 'Nominal (IDR)',
      value: `${isCredit ? '+' : '-'} ${fmtIDR(tx.amount)}`,
      accent: isCredit ? EMERALD : [190, 18, 60],
    },
    { label: 'Status Verifikasi', value: TX_STATUS_META[tx.status].label },
  ]);

  const rows: [string, string][] = [
    ['ID Transaksi', tx.id],
    ['Waktu', fmtDT(tx.createdAt)],
    ['Nama Pembeli', tx.userName],
    ['ID WhatsApp Pembeli', tx.customerId],
    ['Jenis', TX_TYPE_META[tx.type].label],
    ['Arah Dana', isCredit ? 'Masuk (Kredit)' : 'Keluar (Debit)'],
    ['Nominal', `${isCredit ? '+' : '-'} ${fmtIDR(tx.amount)}`],
    ['Metode', tx.method.toUpperCase()],
    ['Status', TX_STATUS_META[tx.status].label],
    ['No. Order Terkait', tx.orderId || '-'],
    [
      tx.bankSplits && tx.bankSplits.length > 1
        ? `Rekening Tujuan (${tx.bankSplits.length} Bank)`
        : 'Rekening Tujuan (Snapshot)',
      formatTxBankSummary(tx),
    ],
    ['Catatan', tx.note || '-'],
    ['Alasan Penolakan', tx.rejectReason || '-'],
  ];

  autoTable(doc, {
    startY: y,
    head: [['Keterangan', 'Nilai']],
    body: rows,
    theme: 'grid',
    margin: { left: 14, right: 14 },
    headStyles: { fillColor: SLATE_900, textColor: [255, 255, 255], fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: SLATE_900, cellPadding: 3 },
    columnStyles: {
      0: { cellWidth: 62, fontStyle: 'bold', textColor: SLATE_600, fillColor: [248, 250, 252] },
    },
  });

  y = getLastAutoTableY(doc, y + 80) + 10;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_500);
  doc.text('Dokumen ini dibuat otomatis dari buku besar resmi sistem dan tidak memerlukan tanda tangan basah.', 14, y);

  addFooters(doc, businessName);
  doc.save(`Bukti_Transaksi_${safeFilename(tx.id)}.pdf`);
}

/**
 * 3. Buyer Account Statement PDF (Pembeli)
 */
export async function exportBuyerStatementPdf(
  customer: CustomerRecord,
  orders: OrderRecord[],
  transactions: TransactionRecord[],
  businessName = 'Hamra Exchange'
): Promise<void> {
  const { doc, startY } = await createBrandedDoc(
    'LAPORAN SALDO & RIWAYAT PEMBELI',
    `${customer.name}  |  WhatsApp: ${customer.phone}`,
    businessName,
    'landscape'
  );

  const pendCount = transactions.filter((t) => t.type === 'deposit' && t.status === 'pending').length;
  let y = drawSummaryBoxes(doc, startY, [
    { label: 'Saldo Aktif (IDR)', value: fmtIDR(customer.balanceIdr), accent: EMERALD },
    { label: 'Total Pesanan', value: String(orders.length) },
    { label: 'Total Transaksi', value: String(transactions.length) },
    { label: 'Deposit Menunggu', value: String(pendCount) },
  ]);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...SLATE_900);
  doc.text('Riwayat Pesanan', 14, y + 2);

  autoTable(doc, {
    startY: y + 5,
    head: [['No. Order', 'Tanggal', 'Nominal', 'Setara IDR', 'Kurs', 'Tujuan', 'Status', 'Pembayaran']],
    body: orders.length
      ? orders.map((o) => [
          o.id,
          o.date,
          `${fmtNum(o.nominal)} ${o.currency}`,
          fmtIDR(o.equivalentIdr),
          fmtNum(o.kurs),
          o.tujuan || '-',
          STATUS_META[o.status].label,
          paymentStatusText(o.paymentStatus),
        ])
      : [['-', '-', '-', '-', '-', 'Belum ada pesanan', '-', '-']],
    theme: 'striped',
    margin: { left: 14, right: 14 },
    headStyles: { fillColor: SLATE_900, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
  });

  y = getLastAutoTableY(doc, y + 40) + 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...SLATE_900);
  doc.text('Riwayat Saldo & Deposit', 14, y);

  autoTable(doc, {
    startY: y + 3,
    head: [['ID', 'Waktu', 'Jenis', 'Keterangan / Rekening', 'Jumlah (IDR)', 'Status']],
    body: transactions.length
      ? transactions.map((t) => {
          const bankTxt = formatTxBankInline(t);
          return [
            t.id,
            fmtDT(t.createdAt),
            TX_TYPE_META[t.type].label,
            bankTxt ? `${t.note || t.method} (${bankTxt})` : t.note || t.method,
            `${t.direction === 'credit' ? '+' : '-'} ${fmtIDR(t.amount)}`,
            TX_STATUS_META[t.status].label,
          ];
        })
      : [['-', '-', '-', 'Belum ada catatan transaksi', '-', '-']],
    theme: 'striped',
    margin: { left: 14, right: 14 },
    headStyles: { fillColor: SLATE_900, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
  });

  addFooters(doc, businessName);
  doc.save(`Laporan_Pembeli_${safeFilename(customer.phone)}.pdf`);
}

/**
 * 4. PIC / Agen Orders (& optional Commission) Report PDF
 */
export async function exportSalesReportPdf(
  salesUser: UserProfile,
  orders: OrderRecord[],
  commissionRate: number,
  businessName = 'Hamra Exchange',
  commissionEnabled = false
): Promise<void> {
  const completed = orders.filter((o) => o.status === 'completed');
  const volIdr = completed.reduce((s, o) => s + Number(o.equivalentIdr || 0), 0);
  const commIdr = Math.round((volIdr * commissionRate) / 100);

  const title = commissionEnabled ? 'LAPORAN PESANAN & KOMISI PIC / AGEN' : 'LAPORAN PESANAN PIC / AGEN';
  const subtitle = commissionEnabled
    ? `PIC / Agen: ${salesUser.name} (${salesUser.email})  |  Tarif Komisi: ${commissionRate}%`
    : `PIC / Agen: ${salesUser.name} (${salesUser.email})`;

  const { doc, startY } = await createBrandedDoc(title, subtitle, businessName, 'landscape');

  const summaryItems: { label: string; value: string; accent?: [number, number, number] }[] = [
    { label: 'Total Pesanan', value: String(orders.length) },
    { label: 'Pesanan Selesai', value: String(completed.length), accent: EMERALD },
    { label: 'Volume Selesai', value: fmtIDR(volIdr) },
  ];
  if (commissionEnabled) {
    summaryItems.push({ label: `Komisi (${commissionRate}%)`, value: fmtIDR(commIdr), accent: GOLD });
  }
  const y = drawSummaryBoxes(doc, startY, summaryItems);

  autoTable(doc, {
    startY: y,
    head: [['No. Order', 'Tanggal', 'Pembeli', 'WhatsApp', 'Nominal', 'Setara IDR', 'Kurs', 'Transfer', 'Status']],
    body: orders.length
      ? orders.map((o) => [
          o.id,
          o.date,
          o.customerName,
          o.buyerPhone,
          `${fmtNum(o.nominal)} ${o.currency}`,
          fmtIDR(o.equivalentIdr),
          fmtNum(o.kurs),
          o.statusTransfer.toUpperCase(),
          STATUS_META[o.status].label,
        ])
      : [['-', '-', 'Belum ada pesanan', '-', '-', '-', '-', '-', '-']],
    theme: 'striped',
    margin: { left: 14, right: 14 },
    headStyles: { fillColor: SLATE_900, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
  });

  addFooters(doc, businessName);
  doc.save(`Laporan_PIC_Agen_${safeFilename(salesUser.name)}.pdf`);
}

/**
 * 5. Sender Delivery Tasks Recap PDF (Pengirim)
 */
export async function exportSenderReportPdf(
  senderUser: UserProfile,
  orders: OrderRecord[],
  businessName = 'Hamra Exchange'
): Promise<void> {
  const activeCount = orders.filter((o) => o.status === 'processing').length;
  const doneCount = orders.filter((o) => o.status === 'sent' || o.status === 'completed').length;

  const { doc, startY } = await createBrandedDoc(
    'REKAP TUGAS PENGIRIMAN KURIR',
    `Pengirim: ${senderUser.name} (${senderUser.email})`,
    businessName,
    'landscape'
  );

  const y = drawSummaryBoxes(doc, startY, [
    { label: 'Total Tugas', value: String(orders.length) },
    { label: 'Perlu Dikirim', value: String(activeCount) },
    { label: 'Terkirim / Selesai', value: String(doneCount), accent: EMERALD },
  ]);

  autoTable(doc, {
    startY: y,
    head: [['No. Order', 'Tanggal', 'Penerima', 'Nominal', 'Tujuan', 'Reservasi', 'Status', 'Bukti']],
    body: orders.length
      ? orders.map((o) => [
          o.id,
          o.date,
          o.customerName,
          `${fmtNum(o.nominal)} ${o.currency}`,
          o.tujuan || '-',
          o.reservasi || '-',
          STATUS_META[o.status].label,
          o.hasSenderProof ? 'Ada' : 'Belum',
        ])
      : [['-', '-', 'Belum ada tugas pengiriman', '-', '-', '-', '-', '-']],
    theme: 'striped',
    margin: { left: 14, right: 14 },
    headStyles: { fillColor: SLATE_900, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
  });

  addFooters(doc, businessName);
  doc.save(`Rekap_Pengirim_${safeFilename(senderUser.name)}.pdf`);
}

/**
 * 6. Admin: All Orders Report PDF
 */
export async function exportOrdersReportPdf(
  orders: OrderRecord[],
  filterLabel: string,
  businessName = 'Hamra Exchange'
): Promise<void> {
  const valid = orders.filter((o) => o.status !== 'cancelled');
  const volIdr = valid.reduce((s, o) => s + Number(o.equivalentIdr || 0), 0);
  const doneCount = orders.filter((o) => o.status === 'completed').length;
  const pendingCount = orders.filter((o) => o.status === 'pending').length;

  const { doc, startY } = await createBrandedDoc(
    'LAPORAN SEMUA PESANAN',
    `Filter: ${filterLabel}`,
    businessName,
    'landscape'
  );

  const y = drawSummaryBoxes(doc, startY, [
    { label: 'Jumlah Pesanan', value: String(orders.length) },
    { label: 'Volume Valid (IDR)', value: fmtIDR(volIdr), accent: EMERALD },
    { label: 'Menunggu', value: String(pendingCount) },
    { label: 'Selesai', value: String(doneCount) },
  ]);

  autoTable(doc, {
    startY: y,
    head: [['No. Order', 'Tanggal', 'Pembeli', 'Nominal', 'Setara IDR', 'PIC / Agen', 'Pengirim', 'Status', 'Pembayaran']],
    body: orders.length
      ? orders.map((o) => [
          o.id,
          o.date,
          `${o.customerName}\n${o.buyerPhone}`,
          `${fmtNum(o.nominal)} ${o.currency}`,
          fmtIDR(o.equivalentIdr),
          o.salesName,
          o.senderName || '-',
          STATUS_META[o.status].label,
          paymentStatusText(o.paymentStatus),
        ])
      : [['-', '-', 'Tidak ada data pesanan', '-', '-', '-', '-', '-', '-']],
    theme: 'striped',
    margin: { left: 14, right: 14 },
    headStyles: { fillColor: SLATE_900, fontSize: 7.5 },
    bodyStyles: { fontSize: 7.5 },
  });

  addFooters(doc, businessName);
  doc.save(`Laporan_Pesanan_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/**
 * 7. Admin: Customers CRM & Balance Report PDF
 */
export async function exportCustomersReportPdf(
  customers: CustomerRecord[],
  businessName = 'Hamra Exchange'
): Promise<void> {
  const totalBalance = customers.reduce((s, c) => s + Number(c.balanceIdr || 0), 0);
  const totalVolume = customers.reduce((s, c) => s + Number(c.totalVolumeIdr || 0), 0);

  const { doc, startY } = await createBrandedDoc(
    'LAPORAN DATA PEMBELI & SALDO',
    'Daftar lengkap pembeli terdaftar dan total saldo aktif',
    businessName,
    'landscape'
  );

  const y = drawSummaryBoxes(doc, startY, [
    { label: 'Total Pembeli', value: String(customers.length) },
    { label: 'Total Saldo Pembeli', value: fmtIDR(totalBalance), accent: EMERALD },
    { label: 'Total Volume Order', value: fmtIDR(totalVolume) },
  ]);

  autoTable(doc, {
    startY: y,
    head: [['Nama Pembeli', 'WhatsApp', 'Registrasi', 'PIC / Agen', 'Order', 'Total Volume', 'Saldo Aktif']],
    body: customers.length
      ? customers.map((c) => [
          c.name,
          c.phone,
          c.autoRegistered ? 'Otomatis Order 1' : 'Input Manual',
          c.assignedSalesName || '-',
          String(c.totalOrders),
          fmtIDR(c.totalVolumeIdr),
          fmtIDR(c.balanceIdr),
        ])
      : [['Belum ada data pembeli', '-', '-', '-', '-', '-', '-']],
    theme: 'striped',
    margin: { left: 14, right: 14 },
    headStyles: { fillColor: SLATE_900, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
  });

  addFooters(doc, businessName);
  doc.save(`Laporan_Pembeli_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/**
 * 8. Admin: Financial Ledger Transactions Report PDF
 */
export async function exportTransactionsReportPdf(
  transactions: TransactionRecord[],
  businessName = 'Hamra Exchange'
): Promise<void> {
  const creditSum = transactions
    .filter((t) => t.status === 'approved' && t.direction === 'credit')
    .reduce((s, t) => s + Number(t.amount || 0), 0);
  const debitSum = transactions
    .filter((t) => t.status === 'approved' && t.direction === 'debit')
    .reduce((s, t) => s + Number(t.amount || 0), 0);
  const pendingCount = transactions.filter((t) => t.status === 'pending').length;

  const { doc, startY } = await createBrandedDoc(
    'BUKU BESAR TRANSAKSI & DEPOSIT',
    'Riwayat seluruh deposit, pembayaran saldo, penyesuaian, dan refund',
    businessName,
    'landscape'
  );

  const y = drawSummaryBoxes(doc, startY, [
    { label: 'Total Transaksi', value: String(transactions.length) },
    { label: 'Total Masuk (Disetujui)', value: fmtIDR(creditSum), accent: EMERALD },
    { label: 'Total Keluar (Disetujui)', value: fmtIDR(debitSum), accent: [190, 18, 60] },
    { label: 'Menunggu Verifikasi', value: String(pendingCount) },
  ]);

  autoTable(doc, {
    startY: y,
    head: [['ID', 'Waktu', 'Pembeli', 'Jenis', 'Rekening / Keterangan', 'Jumlah (IDR)', 'Status']],
    body: transactions.length
      ? transactions.map((t) => {
          const bankTxt = formatTxBankInline(t);
          return [
            t.id,
            fmtDT(t.createdAt),
            `${t.userName} (${t.customerId})`,
            TX_TYPE_META[t.type].label,
            bankTxt ? `${bankTxt} - ${t.note}` : t.note || t.method,
            `${t.direction === 'credit' ? '+' : '-'} ${fmtIDR(t.amount)}`,
            TX_STATUS_META[t.status].label,
          ];
        })
      : [['-', '-', 'Belum ada transaksi', '-', '-', '-', '-']],
    theme: 'striped',
    margin: { left: 14, right: 14 },
    headStyles: { fillColor: SLATE_900, fontSize: 7.5 },
    bodyStyles: { fontSize: 7.5 },
  });

  addFooters(doc, businessName);
  doc.save(`Laporan_Transaksi_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/**
 * 9. Admin: PIC / Agen Performance (& optional Commission) Report PDF
 */
export interface SalesSummaryRow {
  name: string;
  roleLabel: string;
  total: number;
  pending: number;
  processing: number;
  sent: number;
  completed: number;
  volumeIdr: number;
  commissionIdr: number;
}

export async function exportSalesCommissionReportPdf(
  rows: SalesSummaryRow[],
  commissionRate: number,
  businessName = 'Hamra Exchange',
  commissionEnabled = false
): Promise<void> {
  const totalVol = rows.reduce((s, r) => s + r.volumeIdr, 0);
  const totalComm = rows.reduce((s, r) => s + r.commissionIdr, 0);

  const title = commissionEnabled ? 'LAPORAN PERFORMA & KOMISI PIC / AGEN' : 'LAPORAN PERFORMA PIC / AGEN';
  const subtitle = commissionEnabled
    ? `Tarif komisi aktif: ${commissionRate}% dari volume pesanan selesai`
    : 'Ringkasan aktivitas dan volume pesanan selesai per PIC / Agen';

  const { doc, startY } = await createBrandedDoc(title, subtitle, businessName, 'landscape');

  const summaryItems: { label: string; value: string; accent?: [number, number, number] }[] = [
    { label: 'Total PIC / Agen', value: String(rows.length) },
    { label: 'Total Volume Selesai', value: fmtIDR(totalVol), accent: EMERALD },
  ];
  if (commissionEnabled) {
    summaryItems.push({ label: 'Total Komisi', value: fmtIDR(totalComm), accent: GOLD });
  }
  const y = drawSummaryBoxes(doc, startY, summaryItems);

  const headRow = commissionEnabled
    ? ['PIC / Agen', 'Peran', 'Total', 'Pending', 'Diproses', 'Terkirim', 'Selesai', 'Volume Selesai', 'Komisi']
    : ['PIC / Agen', 'Peran', 'Total', 'Pending', 'Diproses', 'Terkirim', 'Selesai', 'Volume Selesai'];

  autoTable(doc, {
    startY: y,
    head: [headRow],
    body: rows.length
      ? rows.map((r) => {
          const base = [
            r.name,
            r.roleLabel,
            String(r.total),
            String(r.pending),
            String(r.processing),
            String(r.sent),
            String(r.completed),
            fmtIDR(r.volumeIdr),
          ];
          if (commissionEnabled) base.push(fmtIDR(r.commissionIdr));
          return base;
        })
      : [
          commissionEnabled
            ? ['Belum ada data PIC / Agen', '-', '-', '-', '-', '-', '-', '-', '-']
            : ['Belum ada data PIC / Agen', '-', '-', '-', '-', '-', '-', '-'],
        ],
    theme: 'striped',
    margin: { left: 14, right: 14 },
    headStyles: { fillColor: SLATE_900, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
  });

  addFooters(doc, businessName);
  doc.save(
    `${commissionEnabled ? 'Laporan_Komisi_PIC_Agen' : 'Laporan_Performa_PIC_Agen'}_${new Date().toISOString().slice(0, 10)}.pdf`
  );
}

/**
 * 10. Admin: Audit Log Report PDF
 */
export async function exportAuditLogsReportPdf(
  logs: AuditLogRecord[],
  businessName = 'Hamra Exchange'
): Promise<void> {
  const { doc, startY } = await createBrandedDoc(
    'LAPORAN LOG AUDIT SISTEM',
    `Total catatan ditampilkan: ${logs.length}`,
    businessName,
    'landscape'
  );

  autoTable(doc, {
    startY,
    head: [['Waktu', 'Pelaku', 'Peran', 'Kategori', 'Aksi', 'Detail']],
    body: logs.length
      ? logs.map((l) => [
          fmtDT(l.createdAt),
          l.byName,
          ROLE_LABEL[l.byRole],
          l.category,
          l.action,
          l.details,
        ])
      : [['-', '-', '-', '-', 'Belum ada log aktivitas', '-']],
    theme: 'striped',
    margin: { left: 14, right: 14 },
    headStyles: { fillColor: SLATE_900, fontSize: 8 },
    bodyStyles: { fontSize: 7.5 },
  });

  addFooters(doc, businessName);
  doc.save(`Log_Audit_${new Date().toISOString().slice(0, 10)}.pdf`);
}
