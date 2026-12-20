import { jsPDF } from 'jspdf';
import { HAMRA_LOGO_SRC } from '../components/BrandLogo';

interface GuideSection {
  stepNumber: string;
  badge: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  caption: string;
  bullets: string[];
  tip: string;
}

const GUIDE_SECTIONS: GuideSection[] = [
  {
    stepNumber: '01',
    badge: 'ADMIN UTAMA',
    title: 'Persiapan Awal & Pengaturan Sistem',
    subtitle: 'Konfigurasi kurs jual, kurs modal, komisi, stok Cash SAR, rekening bank, dan akun pengguna.',
    imageUrl: '/src/assets/images/guide_step1_admin_setup_1797730138776.jpg',
    caption: 'Gambar 1. Ilustrasi halaman Pengaturan Admin, stok Cash SAR, rekening bank, dan daftar peran pengguna.',
    bullets: [
      'Masuk dengan akun Admin utama (cirumpak@gmail.com) lalu buka menu Pengaturan.',
      'Isi Kurs Jual (IDR per 1 SAR) dan Kurs Modal / Beli agar perhitungan laba Investor akurat dan terkunci pada setiap pesanan baru.',
      'Atur sakelar Komisi PIC / Agen (aktif/nonaktif) beserta persentasenya, serta No. WhatsApp Admin/CS untuk tombol bantuan login.',
      'Perbarui stok Cash SAR dan rate aktif melalui banner Cash SAR agar seluruh pengguna melihat ketersediaan terbaru.',
      'Tambahkan minimal 1 rekening bank tujuan aktif (menu Rekening) untuk menerima transfer deposit dari pembeli.',
      'Daftarkan akun pada menu Pengguna & Akses sesuai peran: Admin, PIC / Agen, Pengirim (Kurir), Pembeli (wajib No. WA), atau Investor (isi Modal & Persentase Bagi Hasil).',
    ],
    tip: 'Setiap perubahan Kurs Modal tidak akan mengubah laba historis pesanan yang sudah tercatat sebelumnya.',
  },
  {
    stepNumber: '02',
    badge: 'SEMUA PERAN',
    title: 'Cara Masuk (Login) via Kode OTP Email & Google',
    subtitle: 'Akses aman khusus akun yang sudah didaftarkan oleh Admin atau PIC / Agen.',
    imageUrl: '/src/assets/images/guide_step2_login_otp_1797730139885.jpg',
    caption: 'Gambar 2. Ilustrasi halaman masuk dengan pilihan tab Kode OTP Email dan Akun Google.',
    bullets: [
      'Buka aplikasi Hamra Exchange melalui browser Chrome atau Safari agar proses login berjalan paling lancar.',
      'Metode 1 — Kode OTP Email (jika email SMTP / Resend sudah aktif): pilih tab Kode OTP Email, masukkan email terdaftar, lalu klik Kirim Kode OTP ke Email.',
      'Cek kotak masuk / folder spam email Anda, masukkan 6 digit kode OTP, lalu klik Verifikasi & Masuk untuk melanjutkan penautan sesi Google.',
      'Metode 2 — Akun Google: pilih tab Akun Google lalu klik Masuk dengan Google menggunakan email yang sudah didaftarkan.',
      'Jika muncul pesan "Email belum terdaftar", klik tombol Hubungi via WhatsApp agar Admin atau PIC / Agen segera mendaftarkan email Anda.',
    ],
    tip: 'Jangan pernah membagikan 6 digit kode OTP email kepada siapa pun. Kode berlaku 10 menit dan hanya untuk satu kali pakai.',
  },
  {
    stepNumber: '03',
    badge: 'PEMBELI',
    title: 'Membuat Pesanan, Penerima Lain & Titik Google Maps',
    subtitle: 'Alur pemesanan langsung dari portal pembeli tanpa menampilkan informasi saldo.',
    imageUrl: '/src/assets/images/guide_step3_buyer_order_1797730140193.jpg',
    caption: 'Gambar 3. Ilustrasi formulir Buat Pesanan Baru dengan konversi otomatis, pin Google Maps, dan opsi penerima lain.',
    bullets: [
      'Jika akun pembeli baru pertama kali masuk dan belum tertaut, lengkapi Nama Lengkap & Nomor WhatsApp aktif pada layar Aktivasi Akun Pembeli.',
      'Klik tombol Buat Pesanan, isi Nominal & pilih mata uang (SAR atau IDR). Sistem menghitung estimasi konversi secara otomatis sesuai kurs aktif.',
      'Isi Tempat / Alamat Pengantaran secara jelas (misalnya nama hotel, nomor kamar, atau kantor).',
      'Klik Pilih Titik di Peta (atau Gunakan GPS Saat Ini) agar kurir menerima pin Google Maps yang akurat untuk navigasi langsung.',
      'Aktifkan Kirim ke Penerima Lain jika pesanan akan diterima orang lain (isi nama dan No. WhatsApp penerima).',
      'Centang Ajukan Deposit Berjangka jika ingin menyepakati skema DP atau jadwal pelunasan dengan PIC / Agen, lalu klik Kirim Pesanan.',
    ],
    tip: 'Menyematkan titik Google Maps membantu kurir tiba lebih cepat dan mengurangi risiko salah alamat.',
  },
  {
    stepNumber: '04',
    badge: 'PEMBELI & ADMIN',
    title: 'Pengajuan Deposit Multi-Rekening (1–5 Bank)',
    subtitle: 'Transfer ke satu atau beberapa rekening tujuan sekaligus dalam satu pengajuan deposit.',
    imageUrl: '/src/assets/images/guide_step4_deposit_id_1797730160900.jpg',
    caption: 'Gambar 4. Ilustrasi pemilihan beberapa rekening bank (BCA, BRI, BSI), rincian nominal, dan unggah bukti transfer.',
    bullets: [
      'Dari portal Pembeli, klik tombol Ajukan Deposit untuk membuka formulir deposit multi-rekening.',
      'Centang 1 hingga 5 rekening tujuan yang aktif (contoh: BCA, BRI, BSI). Gunakan tombol Salin untuk menyalin nomor rekening.',
      'Masukkan nominal transfer pada masing-masing rekening yang dipilih. Total Deposit Gabungan dihitung otomatis.',
      'Pilih Metode Transfer (Transfer Bank / E-Wallet / Setor Tunai) dan isi catatan pengirim bila diperlukan.',
      'Unggah bukti transfer (format JPG/PNG/WebP, maks 5 MB). Anda dapat mengunggah 1 bukti gabungan atau bukti terpisah per rekening.',
      'Klik Kirim Deposit. Admin akan memverifikasi bukti transfer dan menyetujui/menolak permintaan dari dashboard Admin.',
    ],
    tip: 'Admin juga dapat mencatat deposit atau pembayaran order langsung multi-rekening dari menu Transaksi.',
  },
  {
    stepNumber: '05',
    badge: 'PIC / AGEN',
    title: 'Menyiapkan Pesanan, Pilih Pengirim & Deposit Berjangka',
    subtitle: 'Koordinasi ketersediaan Cash SAR, penugasan kurir, serta kesepakatan pembayaran bertahap.',
    imageUrl: '/src/assets/images/guide_step5_pic_final_1797730179053.jpg',
    caption: 'Gambar 5. Ilustrasi ringkasan kinerja PIC / Agen, kartu pesanan dengan progres status, pemilihan pengirim, dan Deposit Berjangka.',
    bullets: [
      'Pantau pesanan masuk dari pembeli melalui filter "Baru dari Pembeli" pada bagian Pesanan Saya.',
      'Cek ketersediaan stok Cash SAR pada banner atas sebelum memproses pengiriman.',
      'Pilih Pengirim / Kurir pada dropdown pesanan untuk menugaskan pengantaran; status otomatis berubah dari Menunggu menjadi Diproses.',
      'Jika pembeli mengajukan skema DP / cicilan, klik pengaturan Deposit Berjangka untuk mengisi nominal DP, tanggal jatuh tempo, dan catatan kesepakatan.',
      'Gunakan tombol Tambah Pembeli untuk mendaftarkan pembeli baru beserta email loginnya (PIC hanya dapat menambah pembeli, bukan staf).',
      'Gunakan fitur Chat untuk koordinasi cepat dengan pembeli, admin, maupun pengirim.',
    ],
    tip: 'PIC / Agen dapat langsung mengunduh laporan PDF pesanan dan komisi (jika fitur komisi diaktifkan Admin).',
  },
  {
    stepNumber: '06',
    badge: 'PENGIRIM (KURIR)',
    title: 'Pengantaran, Live Location & Bukti Penyerahan',
    subtitle: 'Tampilan sederhana khusus kurir: hanya menampilkan jumlah pesanan, penerima, dan lokasi antar.',
    imageUrl: '/src/assets/images/guide_step6_courier_delivery_1797730141195.jpg',
    caption: 'Gambar 6. Ilustrasi peta pelacakan Live Location kurir menuju titik antar serta unggah bukti foto penyerahan.',
    bullets: [
      'Masuk sebagai Pengirim (Kurir) dan buka daftar Perlu Diantar.',
      'Setiap kartu tugas menampilkan jumlah pesanan, nama penerima (termasuk penerima lain jika ada), alamat, dan tombol navigasi Google Maps.',
      'Klik tombol Lokasi untuk membuka peta dan mengaktifkan Live Location selama perjalanan. Berbagi lokasi dapat dihentikan kapan saja.',
      'Gunakan fitur Chat kanal pengiriman untuk memberi kabar kepada pembeli/PIC (misalnya saat sudah tiba di lobi).',
      'Setelah pesanan diserahkan, klik Unggah Bukti Penyerahan, ambil atau pilih foto bukti serah terima, lalu klik Konfirmasi Terkirim.',
      'Status pesanan otomatis berubah ke Terkirim dan Admin dapat menandainya sebagai Selesai.',
    ],
    tip: 'Demi privasi, kurir hanya dapat melihat kanal chat pengiriman dan tidak dapat mengakses data saldo atau laporan keuangan.',
  },
  {
    stepNumber: '07',
    badge: 'INVESTOR & ADMIN',
    title: 'Dashboard Keuntungan Real-Time Investor & Kontrol Akhir',
    subtitle: 'Pemantauan laba bersih, spread kurs, grafik tren, dan bagi hasil tanpa membuka data pribadi pembeli.',
    imageUrl: '/src/assets/images/guide_step7_inv_final_1797730180210.jpg',
    caption: 'Gambar 7. Ilustrasi dashboard Portofolio Investor Real-Time, KPI laba bersih, dan grafik tren keuntungan.',
    bullets: [
      'Investor masuk menggunakan email yang sudah didaftarkan Admin lengkap dengan Modal Terdaftar dan Persentase Bagi Hasil.',
      'Kartu utama menampilkan total porsi keuntungan realisasi Anda secara real-time berdasarkan pesanan berstatus Selesai.',
      'Rumus margin: Laba Kotor = (Kurs Jual - Kurs Modal) × Volume SAR; Laba Bersih = Laba Kotor - Komisi PIC (jika aktif); Porsi Investor = Laba Bersih × % Bagi Hasil.',
      'Grafik Tren Keuntungan membandingkan Laba Bersih Usaha dan Porsi Investor secara kronologis per hari.',
      'Tabel Rincian Margin hanya menampilkan kode order, status, volume SAR, nilai IDR, kurs jual/modal, dan laba — tanpa nama/kontak/bukti transfer pembeli.',
      'Sementara itu, Admin mengonfirmasi pesanan Terkirim menjadi Selesai (atau membatalkan dengan refund saldo otomatis) dan memantau Audit Log.',
    ],
    tip: 'Pastikan Admin selalu mengisi Kurs Modal di menu Pengaturan agar setiap pesanan baru menampilkan spread keuntungan yang akurat.',
  },
];

interface LoadedImage {
  dataUrl: string;
  ratio: number;
}

const imageCache = new Map<string, LoadedImage | null>();

async function loadImageAsJpeg(src: string, maxDim = 1400, quality = 0.88): Promise<LoadedImage | null> {
  if (imageCache.has(src)) return imageCache.get(src) ?? null;
  const loaded = await new Promise<LoadedImage | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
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
        resolve({
          dataUrl: canvas.toDataURL('image/jpeg', quality),
          ratio: w / h,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
  imageCache.set(src, loaded);
  return loaded;
}

const SLATE_900: [number, number, number] = [15, 23, 42];
const SLATE_700: [number, number, number] = [51, 65, 85];
const SLATE_500: [number, number, number] = [100, 116, 139];
const SLATE_200: [number, number, number] = [226, 232, 240];
const SLATE_100: [number, number, number] = [241, 245, 249];
const SLATE_50: [number, number, number] = [248, 250, 252];
const EMERALD_700: [number, number, number] = [4, 120, 87];
const EMERALD_50: [number, number, number] = [236, 253, 245];
const EMERALD_200: [number, number, number] = [167, 243, 208];
const GOLD: [number, number, number] = [184, 134, 11];
const WHITE: [number, number, number] = [255, 255, 255];

export async function exportOperatingGuidePdf(businessName = 'Hamra Exchange'): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 15;
  const contentW = pageW - marginX * 2;
  const printedDate = new Date().toLocaleString('id-ID', {
    dateStyle: 'long',
    timeStyle: 'short',
  });

  // Load logo and all step illustrations in parallel
  const [logo, ...sectionImages] = await Promise.all([
    loadImageAsJpeg(HAMRA_LOGO_SRC, 360, 0.9),
    ...GUIDE_SECTIONS.map((s) => loadImageAsJpeg(s.imageUrl, 1280, 0.86)),
  ]);

  // ---------------------------------------------------
  // PAGE 1: COVER + TABLE OF CONTENTS
  // ---------------------------------------------------
  doc.setFillColor(...SLATE_900);
  doc.rect(0, 0, pageW, 108, 'F');
  doc.setFillColor(...GOLD);
  doc.rect(0, 108, pageW, 2, 'F');

  if (logo) {
    const logoH = 22;
    const logoW = logoH * logo.ratio;
    doc.setFillColor(...WHITE);
    doc.roundedRect(marginX, 18, logoW + 6, logoH + 6, 3, 3, 'F');
    doc.addImage(logo.dataUrl, 'JPEG', marginX + 3, 21, logoW, logoH);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(110, 231, 183);
  doc.text('BUKU PANDUAN RESMI · LENGKAP DENGAN ILUSTRASI', marginX, 58);

  doc.setFontSize(26);
  doc.setTextColor(...WHITE);
  doc.text('Panduan Pengoperasian', marginX, 71);
  doc.setFontSize(18);
  doc.setTextColor(226, 232, 240);
  doc.text(`${businessName} — IDR ⇄ SAR`, marginX, 82);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  const intro =
    'Dokumen ini menjelaskan langkah demi langkah pengoperasian aplikasi untuk seluruh peran: Admin, PIC / Agen, Pembeli, Pengirim (Kurir), dan Investor, lengkap dengan ilustrasi visual tiap tahap.';
  doc.text(doc.splitTextToSize(intro, contentW), marginX, 92);

  // Table of contents
  let y = 124;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...SLATE_900);
  doc.text('Daftar Isi Panduan', marginX, y);
  y += 6;

  doc.setDrawColor(...SLATE_200);
  doc.setLineWidth(0.3);
  doc.line(marginX, y, pageW - marginX, y);
  y += 6;

  GUIDE_SECTIONS.forEach((sec, idx) => {
    doc.setFillColor(...SLATE_50);
    doc.setDrawColor(...SLATE_200);
    doc.roundedRect(marginX, y, contentW, 14, 2, 2, 'FD');

    doc.setFillColor(...SLATE_900);
    doc.roundedRect(marginX + 3, y + 3, 10, 8, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...WHITE);
    doc.text(sec.stepNumber, marginX + 8, y + 8.3, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...SLATE_900);
    doc.text(sec.title, marginX + 16, y + 6.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...SLATE_500);
    doc.text(sec.badge, marginX + 16, y + 11.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE_700);
    doc.text(`Hal. ${idx + 2}`, pageW - marginX - 4, y + 8.3, { align: 'right' });

    y += 16.5;
  });

  // Quick summary box
  y += 4;
  doc.setFillColor(...EMERALD_50);
  doc.setDrawColor(...EMERALD_200);
  doc.roundedRect(marginX, y, contentW, 24, 2.5, 2.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...EMERALD_700);
  doc.text('Alur Utama Transaksi', marginX + 5, y + 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(...SLATE_700);
  doc.text(
    '1. Admin menyiapkan Kurs, Rekening, & Akun  →  2. Pembeli Memesan & Deposit Multi-Rekening  →  3. PIC / Agen Memilih Pengirim & Mengatur Deposit Berjangka  →  4. Kurir Mengantar & Unggah Bukti  →  5. Admin Selesaikan & Investor Pantau Laba Real-Time.',
    marginX + 5,
    y + 13,
    { maxWidth: contentW - 10, lineHeightFactor: 1.45 }
  );

  // Cover footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_500);
  doc.text(`Dicetak pada: ${printedDate}`, marginX, pageH - 12);
  doc.text(`${businessName} · Panduan Operasional`, pageW - marginX, pageH - 12, { align: 'right' });

  // ---------------------------------------------------
  // PAGES 2–8: ONE ILLUSTRATED STEP PER PAGE
  // ---------------------------------------------------
  GUIDE_SECTIONS.forEach((sec, idx) => {
    doc.addPage();
    const pageNum = idx + 2;

    // Top thin header band
    doc.setFillColor(...SLATE_900);
    doc.rect(0, 0, pageW, 14, 'F');
    doc.setFillColor(...GOLD);
    doc.rect(0, 14, pageW, 1, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...WHITE);
    doc.text(`${businessName.toUpperCase()}  ·  PANDUAN PENGOPERASIAN`, marginX, 9.2);
    doc.setTextColor(110, 231, 183);
    doc.text(`LANGKAH ${sec.stepNumber} / ${String(GUIDE_SECTIONS.length).padStart(2, '0')}`, pageW - marginX, 9.2, {
      align: 'right',
    });

    // Step badge + title
    let curY = 25;
    doc.setFillColor(...SLATE_100);
    doc.setDrawColor(...SLATE_200);
    doc.roundedRect(marginX, curY - 4.5, 34, 6.5, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...SLATE_700);
    doc.text(sec.badge, marginX + 17, curY - 0.2, { align: 'center' });

    curY += 9;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(...SLATE_900);
    const titleLines = doc.splitTextToSize(sec.title, contentW);
    doc.text(titleLines, marginX, curY);
    curY += titleLines.length * 7;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...SLATE_500);
    const subLines = doc.splitTextToSize(sec.subtitle, contentW);
    doc.text(subLines, marginX, curY);
    curY += subLines.length * 5 + 3;

    // Illustration frame
    const img = sectionImages[idx];
    const maxImgW = contentW;
    const maxImgH = 98;
    let frameH = 82;
    if (img) {
      let drawW = maxImgW;
      let drawH = drawW / img.ratio;
      if (drawH > maxImgH) {
        drawH = maxImgH;
        drawW = drawH * img.ratio;
      }
      frameH = drawH + 4;
      const offsetX = marginX + (contentW - drawW) / 2;
      doc.setFillColor(...SLATE_50);
      doc.setDrawColor(...SLATE_200);
      doc.setLineWidth(0.35);
      doc.roundedRect(marginX, curY, contentW, frameH, 2.5, 2.5, 'FD');
      doc.addImage(img.dataUrl, 'JPEG', offsetX, curY + 2, drawW, drawH);
    } else {
      doc.setFillColor(...SLATE_100);
      doc.roundedRect(marginX, curY, contentW, frameH, 2.5, 2.5, 'F');
    }
    curY += frameH + 4.5;

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.8);
    doc.setTextColor(...SLATE_500);
    doc.text(sec.caption, pageW / 2, curY, { align: 'center' });
    curY += 8;

    // Step-by-step instructions
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...SLATE_900);
    doc.text('Langkah-Langkah Operasional', marginX, curY);
    curY += 5;

    doc.setDrawColor(...SLATE_200);
    doc.setLineWidth(0.25);
    doc.line(marginX, curY, pageW - marginX, curY);
    curY += 6;

    sec.bullets.forEach((bullet, bIdx) => {
      const wrapped = doc.splitTextToSize(bullet, contentW - 11);
      const itemH = Math.max(8.5, wrapped.length * 4.8 + 2.5);

      doc.setFillColor(...SLATE_900);
      doc.circle(marginX + 3.2, curY + 2, 2.9, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...WHITE);
      doc.text(String(bIdx + 1), marginX + 3.2, curY + 3, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.2);
      doc.setTextColor(...SLATE_700);
      doc.text(wrapped, marginX + 9.5, curY + 3, { lineHeightFactor: 1.4 });

      curY += itemH + 1.5;
    });

    // Tip callout box anchored cleanly above footer
    const tipLines = doc.splitTextToSize(`Tips Penting: ${sec.tip}`, contentW - 12);
    const tipH = tipLines.length * 4.8 + 8;
    const tipY = Math.min(Math.max(curY + 3, pageH - 22 - tipH), pageH - 20 - tipH);

    doc.setFillColor(...EMERALD_50);
    doc.setDrawColor(...EMERALD_200);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginX, tipY, contentW, tipH, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...EMERALD_700);
    doc.text(tipLines, marginX + 6, tipY + 6.8, { lineHeightFactor: 1.38 });

    // Footer
    doc.setDrawColor(...SLATE_200);
    doc.line(marginX, pageH - 15, pageW - marginX, pageH - 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...SLATE_500);
    doc.text(`${businessName} · Panduan Pengoperasian Bergambar`, marginX, pageH - 10);
    doc.text(`Halaman ${pageNum} dari ${GUIDE_SECTIONS.length + 1}`, pageW - marginX, pageH - 10, {
      align: 'right',
    });
  });

  doc.save(`Panduan_Pengoperasian_${businessName.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`);
}
