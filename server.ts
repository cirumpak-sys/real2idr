import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import nodemailer from 'nodemailer';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const MAX_STORE_SIZE = 5000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_REQ_PER_IP = 20;
const MAX_REQ_PER_EMAIL = 6;

const TICKET_SECRET = process.env.OTP_SECRET || crypto.randomBytes(32).toString('hex');

interface OtpEntry {
  email: string;
  salt: string;
  hash: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
}

interface RateEntry {
  count: number;
  resetAt: number;
}

const otpStore = new Map<string, OtpEntry>();
const ipRateStore = new Map<string, RateEntry>();
const emailRateStore = new Map<string, RateEntry>();

const EMAIL_RE = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;
const OTP_RE = /^[0-9]{6}$/;

function getMailProvider(): 'resend' | 'smtp' | 'none' {
  if (process.env.RESEND_API_KEY?.trim()) return 'resend';
  if (
    process.env.SMTP_HOST?.trim() &&
    process.env.SMTP_USER?.trim() &&
    process.env.SMTP_PASS?.trim()
  ) {
    return 'smtp';
  }
  return 'none';
}

function hashOtp(code: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signTicket(email: string): { ticket: string; expiresAt: number } {
  const expiresAt = Date.now() + 15 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ email, expiresAt })).toString('base64url');
  const sig = crypto.createHmac('sha256', TICKET_SECRET).update(payload).digest('base64url');
  return { ticket: `${payload}.${sig}`, expiresAt };
}

function checkRateLimit(store: Map<string, RateEntry>, key: string, max: number): boolean {
  const now = Date.now();
  const entry = store.get(key);
  if (!entry || now > entry.resetAt) {
    if (store.size >= MAX_STORE_SIZE) {
      for (const [k, v] of store.entries()) {
        if (now > v.resetAt) store.delete(k);
      }
    }
    store.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= max) return false;
  entry.count += 1;
  return true;
}

function cleanupExpired(): void {
  const now = Date.now();
  for (const [k, v] of otpStore.entries()) {
    if (now > v.expiresAt) otpStore.delete(k);
  }
  for (const [k, v] of ipRateStore.entries()) {
    if (now > v.resetAt) ipRateStore.delete(k);
  }
  for (const [k, v] of emailRateStore.entries()) {
    if (now > v.resetAt) emailRateStore.delete(k);
  }
}

setInterval(cleanupExpired, 5 * 60 * 1000).unref();

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function buildOtpHtml(code: string): string {
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 28px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px;">
      <h2 style="margin: 0 0 8px; color: #0f172a; font-size: 20px;">Hamra Exchange</h2>
      <p style="margin: 0 0 20px; color: #475569; font-size: 14px; line-height: 1.5;">
        Gunakan kode OTP berikut untuk memverifikasi dan menautkan email Anda saat masuk ke aplikasi:
      </p>
      <div style="background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 12px; padding: 18px; text-align: center; margin-bottom: 20px;">
        <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #0f172a;">${code}</span>
      </div>
      <p style="margin: 0 0 8px; color: #64748b; font-size: 12px; line-height: 1.5;">
        Kode ini berlaku selama <strong>10 menit</strong> dan hanya dapat digunakan satu kali. Jangan bagikan kode ini kepada siapa pun.
      </p>
      <p style="margin: 0; color: #94a3b8; font-size: 11px;">
        Jika Anda tidak meminta kode ini, silakan abaikan email ini.
      </p>
    </div>
  `;
}

async function sendOtpEmail(toEmail: string, code: string): Promise<void> {
  const provider = getMailProvider();
  const subject = `Kode OTP Masuk Hamra Exchange: ${code}`;
  const text = `Kode OTP Hamra Exchange Anda: ${code}\nBerlaku selama 10 menit. Jangan bagikan kode ini kepada siapa pun.`;
  const html = buildOtpHtml(code);

  if (provider === 'resend') {
    const apiKey = process.env.RESEND_API_KEY!.trim();
    const from = process.env.RESEND_FROM?.trim() || 'Hamra Exchange <onboarding@resend.dev>';
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to: [toEmail], subject, text, html }),
    });
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      throw new Error(`RESEND_ERROR:${resp.status}:${errBody.slice(0, 120)}`);
    }
    return;
  }

  if (provider === 'smtp') {
    const port = Number(process.env.SMTP_PORT || 587);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST!.trim(),
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER!.trim(),
        pass: process.env.SMTP_PASS!.trim(),
      },
    });
    const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER!.trim();
    await transporter.sendMail({ from, to: toEmail, subject, text, html });
    return;
  }

  throw new Error('MAIL_NOT_CONFIGURED');
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));
  app.use((err: unknown, _req: Request, res: Response, next: (e?: unknown) => void) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'INVALID_JSON', message: 'Format data JSON tidak valid.' });
      return;
    }
    next(err);
  });

  app.get('/api/otp/status', (_req: Request, res: Response) => {
    const provider = getMailProvider();
    res.json({ configured: provider !== 'none', provider });
  });

  app.post('/api/otp/request', async (req: Request, res: Response) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      if (!EMAIL_RE.test(email) || email.length > 200) {
        res.status(400).json({ error: 'INVALID_EMAIL', message: 'Format alamat email tidak valid.' });
        return;
      }

      const provider = getMailProvider();
      if (provider === 'none') {
        res.status(503).json({
          error: 'MAIL_NOT_CONFIGURED',
          message:
            'Layanan email OTP belum dikonfigurasi oleh Admin (RESEND_API_KEY atau SMTP_*). Silakan gunakan tombol Masuk dengan Google untuk sementara.',
        });
        return;
      }

      const ip = getClientIp(req);
      if (!checkRateLimit(ipRateStore, ip, MAX_REQ_PER_IP)) {
        res.status(429).json({
          error: 'RATE_LIMIT',
          message: 'Terlalu banyak permintaan kode OTP dari perangkat ini. Coba lagi beberapa menit lagi.',
        });
        return;
      }
      if (!checkRateLimit(emailRateStore, email, MAX_REQ_PER_EMAIL)) {
        res.status(429).json({
          error: 'RATE_LIMIT',
          message: 'Terlalu banyak permintaan kode OTP untuk email ini. Coba lagi beberapa menit lagi.',
        });
        return;
      }

      const now = Date.now();
      const prev = otpStore.get(email);
      if (prev && now - prev.lastSentAt < OTP_COOLDOWN_MS) {
        const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - prev.lastSentAt)) / 1000);
        res.status(429).json({
          error: 'COOLDOWN',
          message: `Mohon tunggu ${waitSec} detik sebelum meminta kode OTP baru.`,
          retryAfterSec: waitSec,
        });
        return;
      }

      const code = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashOtp(code, salt);

      if (otpStore.size >= MAX_STORE_SIZE) {
        cleanupExpired();
      }
      await sendOtpEmail(email, code);

      otpStore.set(email, {
        email,
        salt,
        hash,
        expiresAt: now + OTP_TTL_MS,
        lastSentAt: now,
        attempts: 0,
      });

      res.json({
        ok: true,
        email,
        expiresInSec: Math.floor(OTP_TTL_MS / 1000),
        cooldownSec: Math.floor(OTP_COOLDOWN_MS / 1000),
        message: 'Kode OTP 6 digit telah dikirim ke email Anda.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'MAIL_NOT_CONFIGURED') {
        res.status(503).json({
          error: 'MAIL_NOT_CONFIGURED',
          message: 'Layanan pengiriman email OTP belum dikonfigurasi.',
        });
        return;
      }
      console.error('[OTP] send failed:', msg.slice(0, 160));
      res.status(502).json({
        error: 'MAIL_SEND_FAILED',
        message: 'Gagal mengirim email OTP. Periksa konfigurasi email server atau gunakan Masuk dengan Google.',
      });
    }
  });

  app.post('/api/otp/verify', (req: Request, res: Response) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').trim();

    if (!EMAIL_RE.test(email) || !OTP_RE.test(code)) {
      res.status(400).json({
        error: 'INVALID_INPUT',
        message: 'Masukkan email valid dan kode OTP 6 digit angka.',
      });
      return;
    }

    const entry = otpStore.get(email);
    if (!entry) {
      res.status(400).json({
        error: 'OTP_NOT_FOUND',
        message: 'Kode OTP belum diminta atau sudah digunakan. Silakan kirim ulang kode.',
      });
      return;
    }

    if (Date.now() > entry.expiresAt) {
      otpStore.delete(email);
      res.status(400).json({
        error: 'OTP_EXPIRED',
        message: 'Kode OTP sudah kedaluwarsa. Silakan minta kode baru.',
      });
      return;
    }

    if (entry.attempts >= OTP_MAX_ATTEMPTS) {
      otpStore.delete(email);
      res.status(429).json({
        error: 'OTP_LOCKED',
        message: 'Batas percobaan salah tercapai. Silakan minta kode OTP baru.',
      });
      return;
    }

    const candidateHash = hashOtp(code, entry.salt);
    if (!safeEqualHex(candidateHash, entry.hash)) {
      entry.attempts += 1;
      const remaining = Math.max(0, OTP_MAX_ATTEMPTS - entry.attempts);
      if (remaining === 0) {
        otpStore.delete(email);
      }
      res.status(400).json({
        error: 'OTP_INVALID',
        message:
          remaining > 0
            ? `Kode OTP tidak sesuai. Sisa percobaan: ${remaining}.`
            : 'Kode OTP tidak sesuai dan dibatalkan. Silakan minta kode baru.',
      });
      return;
    }

    otpStore.delete(email);
    const { ticket, expiresAt } = signTicket(email);
    res.json({
      verified: true,
      email,
      ticket,
      expiresAt,
      message: 'Email berhasil diverifikasi dengan kode OTP.',
    });
  });

  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Endpoint API tidak ditemukan.' });
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      plugins: [
        {
          name: 'disable-vite-hmr-client-ws',
          enforce: 'post',
          transform(code, id) {
            if (id.includes('vite/dist/client/client.mjs') || id === '/@vite/client') {
              const noOpTransport = `const transport = { async connect() {}, async disconnect() {}, async send() {}, async invoke() { return undefined; } };`;
              const updated = code.replace(
                /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);/,
                noOpTransport,
              );
              return {
                code: updated,
                map: null,
              };
            }
            return null;
          },
        },
      ],
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hamra Exchange server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
