import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const PHONE_REGEX = /^[0-9]{8,15}$/;
const API_KEY_REGEX = /^[A-Za-z0-9_-]{3,64}$/;
const NTFY_TOPIC_REGEX = /^[A-Za-z0-9_-]{3,64}$/;

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 10000): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'PantauBangkom' });
  });

  app.post('/api/notify/whatsapp', async (req: Request, res: Response) => {
    const rawPhone = sanitizeText(req.body?.phone, 24).replace(/\D/g, '');
    const normalizedPhone = rawPhone.startsWith('0') ? `62${rawPhone.slice(1)}` : rawPhone;
    const apiKey = sanitizeText(req.body?.apiKey, 64);
    const message = sanitizeText(req.body?.message, 1500);

    if (!PHONE_REGEX.test(normalizedPhone)) {
      res.status(400).json({ ok: false, error: 'Nomor WhatsApp harus format internasional tanpa +, contoh: 6281234567890.' });
      return;
    }
    if (!API_KEY_REGEX.test(apiKey)) {
      res.status(400).json({ ok: false, error: 'API Key CallMeBot tidak valid (3–64 karakter huruf/angka).' });
      return;
    }
    if (!message) {
      res.status(400).json({ ok: false, error: 'Isi pesan notifikasi tidak boleh kosong.' });
      return;
    }

    const targetUrl = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(normalizedPhone)}&text=${encodeURIComponent(message)}&apikey=${encodeURIComponent(apiKey)}`;

    try {
      const upstream = await fetchWithTimeout(targetUrl, {
        method: 'GET',
        headers: { 'User-Agent': 'PantauBangkom-Notifier/1.0' },
      });
      const rawText = (await upstream.text()).slice(0, 800);
      const plainText = rawText
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .replaceAll(apiKey, '***')
        .replaceAll(normalizedPhone, '***')
        .trim()
        .slice(0, 220);

      const lowerBody = plainText.toLowerCase();
      const failedByBody =
        lowerBody.includes('apikey is invalid') ||
        lowerBody.includes('api key is invalid') ||
        lowerBody.includes('not activated') ||
        lowerBody.includes('not found') ||
        lowerBody.includes('wrong') ||
        lowerBody.includes('error') ||
        lowerBody.includes('paused') ||
        lowerBody.includes('blocked') ||
        lowerBody.includes('daily limit') ||
        lowerBody.includes('limit reached');

      if (!upstream.ok || failedByBody) {
        res.status(upstream.ok ? 400 : 502).json({
          ok: false,
          status: upstream.status,
          error: plainText
            ? `Respon CallMeBot: ${plainText}`
            : `Gagal menghubungi CallMeBot (kode HTTP ${upstream.status}).`,
        });
        return;
      }

      res.json({
        ok: true,
        status: upstream.status,
        detail: plainText
          ? `CallMeBot: ${plainText}`
          : 'Permintaan berhasil diteruskan ke CallMeBot (pesan masuk antrean).',
      });
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      res.status(504).json({
        ok: false,
        error: isTimeout
          ? 'Koneksi ke CallMeBot terlalu lama (timeout 10 detik).'
          : 'Tidak dapat menghubungi layanan CallMeBot saat ini.',
      });
    }
  });

  app.post('/api/notify/ntfy', async (req: Request, res: Response) => {
    const topic = sanitizeText(req.body?.topic, 64);
    const title = sanitizeText(req.body?.title, 120) || 'PantauBangkom';
    const message = sanitizeText(req.body?.message, 1500);
    const clickUrlRaw = sanitizeText(req.body?.clickUrl, 500);

    if (!NTFY_TOPIC_REGEX.test(topic)) {
      res.status(400).json({
        ok: false,
        error: 'Nama topik ntfy hanya boleh huruf, angka, garis bawah, atau tanda minus (3–64 karakter).',
      });
      return;
    }
    if (!message) {
      res.status(400).json({ ok: false, error: 'Isi pesan notifikasi tidak boleh kosong.' });
      return;
    }

    const headers: Record<string, string> = {
      Title: title,
      Priority: 'default',
      'Content-Type': 'text/plain; charset=utf-8',
    };

    if (clickUrlRaw) {
      try {
        const parsedClick = new URL(clickUrlRaw);
        if (parsedClick.protocol === 'https:' || parsedClick.protocol === 'http:') {
          headers.Click = parsedClick.toString();
        }
      } catch {
        // Ignore invalid optional click URL
      }
    }

    const targetUrl = `https://ntfy.sh/${encodeURIComponent(topic)}`;

    try {
      const upstream = await fetchWithTimeout(targetUrl, {
        method: 'POST',
        headers,
        body: message,
      });

      if (!upstream.ok) {
        res.status(502).json({
          ok: false,
          status: upstream.status,
          error: `ntfy.sh mengembalikan kode HTTP ${upstream.status}.`,
        });
        return;
      }

      res.json({
        ok: true,
        status: upstream.status,
        detail: `Notifikasi terkirim ke topik ntfy.sh/${topic}.`,
      });
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      res.status(504).json({
        ok: false,
        error: isTimeout
          ? 'Koneksi ke ntfy.sh terlalu lama (timeout 10 detik).'
          : 'Tidak dapat menghubungi layanan ntfy.sh saat ini.',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PantauBangkom berjalan di http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
