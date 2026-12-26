import JSZip from 'jszip';

export interface LocalBotBundleInput {
  port: number;
  botToken: string;
}

function buildPackageJson(): string {
  return JSON.stringify(
    {
      name: 'pantaubangkom-wa-bot',
      version: '1.0.0',
      private: true,
      type: 'module',
      scripts: {
        start: 'node bot.mjs',
      },
      dependencies: {
        '@whiskeysockets/baileys': '^6.7.16',
        'qrcode-terminal': '^0.12.0',
        pino: '^9.6.0',
      },
    },
    null,
    2
  );
}

function buildEnvFile(port: number, botToken: string): string {
  return `PORT=${port}
BOT_TOKEN=${botToken}
`;
}

function buildGitignore(): string {
  return `node_modules/
auth_info/
.env
`;
}

function buildBotMjs(): string {
  return `import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadDotEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\\r?\\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    if (key && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const PORT = Number(process.env.PORT) || 3100;
const HOST = '127.0.0.1'; // Sengaja hanya di laptop lokal (tidak terbuka ke WiFi/internet)
const BOT_TOKEN = String(process.env.BOT_TOKEN || '').trim();
const AUTH_DIR = path.join(__dirname, 'auth_info');

if (!BOT_TOKEN || BOT_TOKEN.length < 12) {
  console.error('BOT_TOKEN belum diatur di file .env (minimal 12 karakter).');
  process.exit(1);
}

const PHONE_REGEX = /^[0-9]{8,15}$/;

let sock = null;
let isConnected = false;
let connectedUser = '';
let lastStatusText = 'Menunggu koneksi WhatsApp...';

function isAllowedOrigin(origin) {
  if (!origin) return false;
  return (
    origin.startsWith('chrome-extension://') ||
    origin.startsWith('http://127.0.0.1') ||
    origin.startsWith('http://localhost') ||
    origin.endsWith('.run.app')
  );
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 32 * 1024) {
        reject(new Error('Ukuran permintaan terlalu besar.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (_e) {
        reject(new Error('Format JSON tidak valid.'));
      }
    });
    req.on('error', reject);
  });
}

async function connectWhatsApp() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion();

  sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
    browser: ['PantauBangkom Lokal', 'Chrome', '1.0.0'],
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      lastStatusText = 'Silakan scan QR memakai WhatsApp nomor kedua (pengirim).';
      console.log('\\n==================================================');
      console.log('SCAN QR INI DENGAN WHATSAPP NOMOR PENGIRIM (KEDUA)');
      console.log('Buka WA di HP -> Perangkat Tertaut -> Tautkan Perangkat');
      console.log('==================================================\\n');
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'open') {
      isConnected = true;
      const rawId = sock && sock.user && sock.user.id ? sock.user.id : '';
      connectedUser = rawId.split(':')[0] || rawId;
      lastStatusText = 'Terhubung dan siap mengirim notifikasi.';
      console.log('\\n[SIAP] WhatsApp pengirim berhasil terhubung: ' + connectedUser);
      console.log('[INFO] Server lokal aktif di http://' + HOST + ':' + PORT);
      console.log('[INFO] Biarkan jendela ini terbuka selama ingin mengirim notifikasi.\\n');
    }

    if (connection === 'close') {
      isConnected = false;
      const code = lastDisconnect && lastDisconnect.error && lastDisconnect.error.output
        ? lastDisconnect.error.output.statusCode
        : 0;
      const loggedOut = code === DisconnectReason.loggedOut;

      if (loggedOut) {
        lastStatusText = 'Sesi keluar dari HP. Hapus folder auth_info lalu jalankan ulang untuk scan QR baru.';
        console.log('\\n[KELUAR] Sesi WhatsApp terputus/logout dari HP.');
        console.log('[SARAN] Hapus folder auth_info lalu jalankan ulang bot untuk scan QR baru.');
      } else {
        lastStatusText = 'Koneksi terputus sementara, menyambung ulang...';
        console.log('[INFO] Koneksi terputus sementara (kode ' + code + '). Menyambung ulang dalam 5 detik...');
        setTimeout(() => {
          connectWhatsApp().catch((err) => console.error('Gagal menyambung ulang:', err.message));
        }, 5000);
      }
    }
  });
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/', 'http://' + HOST + ':' + PORT);

  if (req.method === 'GET' && reqUrl.pathname === '/health') {
    sendJson(res, 200, {
      ok: true,
      connected: isConnected,
      sender: connectedUser ? connectedUser.slice(0, 4) + '••••' + connectedUser.slice(-3) : '',
      status: lastStatusText,
    });
    return;
  }

  if (req.method === 'GET' && reqUrl.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('PantauBangkom Bot WA Lokal\\nStatus: ' + lastStatusText + '\\nTerhubung: ' + (isConnected ? 'Ya' : 'Belum'));
    return;
  }

  if (req.method === 'POST' && reqUrl.pathname === '/send') {
    const authHeader = String(req.headers.authorization || '');
    const expected = 'Bearer ' + BOT_TOKEN;
    if (authHeader !== expected) {
      sendJson(res, 401, { ok: false, error: 'Token bot lokal tidak cocok.' });
      return;
    }

    if (!sock || !isConnected) {
      sendJson(res, 503, { ok: false, error: 'WhatsApp pengirim belum terhubung. Scan QR di jendela bot terlebih dahulu.' });
      return;
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
      return;
    }

    const rawPhone = String(body.phone || '').replace(/\\D/g, '');
    const normPhone = rawPhone.startsWith('0') ? '62' + rawPhone.slice(1) : rawPhone;
    const message = String(body.message || '').trim().slice(0, 1500);

    if (!PHONE_REGEX.test(normPhone)) {
      sendJson(res, 400, { ok: false, error: 'Nomor tujuan tidak valid. Gunakan format 628xxxxxxxxxx.' });
      return;
    }
    if (!message) {
      sendJson(res, 400, { ok: false, error: 'Isi pesan kosong.' });
      return;
    }

    try {
      const jid = normPhone + '@s.whatsapp.net';
      await sock.sendMessage(jid, { text: message });
      console.log('[TERKIRIM] Pesan berhasil dikirim ke ' + normPhone.slice(0, 4) + '••••' + normPhone.slice(-3));
      sendJson(res, 200, { ok: true, detail: 'Pesan berhasil dikirim lewat nomor WA pengirim lokal.' });
    } catch (err) {
      console.error('[GAGAL]', err && err.message ? err.message : err);
      sendJson(res, 500, { ok: false, error: 'Gagal mengirim pesan WhatsApp: ' + (err && err.message ? err.message : 'kesalahan tidak diketahui') });
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Endpoint tidak ditemukan.' });
});

server.listen(PORT, HOST, () => {
  console.log('PantauBangkom Bot WA Lokal berjalan di http://' + HOST + ':' + PORT);
  connectWhatsApp().catch((err) => {
    console.error('Gagal memulai koneksi WhatsApp:', err);
  });
});

process.on('SIGINT', () => {
  console.log('\\nMenutup bot...');
  server.close(() => process.exit(0));
});
`;
}

function buildWindowsLauncher(): string {
  return `@echo off
title PantauBangkom - Bot WA Lokal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [!] Node.js belum terpasang di komputer ini.
  echo Silakan unduh dan pasang Node.js LTS dari: https://nodejs.org
  echo Setelah selesai, jalankan ulang file MULAI_BOT.bat ini.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [1/2] Memasang komponen bot sekali saja... mohon tunggu...
  call npm install
  if errorlevel 1 (
    echo [!] Gagal memasang komponen. Pastikan internet aktif.
    pause
    exit /b 1
  )
)

echo [2/2] Menjalankan Bot WA Lokal PantauBangkom...
node bot.mjs
pause
`;
}

function buildUnixLauncher(): string {
  return `#!/usr/bin/env bash
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js belum terpasang. Pasang Node.js LTS dari https://nodejs.org"
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Memasang komponen bot sekali saja..."
  npm install || exit 1
fi

node bot.mjs
`;
}

function buildReadme(port: number): string {
  return `PANDUAN BOT WA LOKAL PANTAUBANGKOM (NOMOR WA KEDUA -> NOMOR UTAMA)
==================================================================

Bot ini berjalan 100% lokal di laptop Anda (hanya di alamat http://127.0.0.1:${port}).
Tidak terbuka ke WiFi maupun internet publik, dan tidak butuh sewa server.

LANGKAH PEMASANGAN:
1. Pasang Node.js versi LTS (sekali saja) dari https://nodejs.org
2. Ekstrak file ZIP ini ke folder permanen di laptop (misal: Documents/PantauBangkom-Bot).
3. Jalankan bot:
   - Windows: Klik dua kali file MULAI_BOT.bat
   - Mac/Linux: Jalankan "sh mulai-bot.sh" di Terminal
   (Saat pertama kali dibuka, bot akan otomatis mengunduh komponen yang dibutuhkan.)
4. Scan QR Code yang muncul di jendela hitam:
   - Buka WhatsApp di HP NOMOR KEDUA (pengirim)
   - Masuk ke menu "Perangkat Tertaut" -> "Tautkan Perangkat"
   - Arahkan kamera ke QR Code
   - Setelah tertulis "[SIAP] WhatsApp pengirim berhasil terhubung", bot sudah aktif!
5. Kembali ke dashboard PantauBangkom / Ekstensi Chrome -> klik "Cek Status Bot" dan "Tes Kirim WA".

TIPS:
- Sesi scan QR tersimpan di folder auth_info, jadi lain kali membuka MULAI_BOT.bat tidak perlu scan QR ulang.
- File .env berisi BOT_TOKEN rahasia yang cocok dengan dashboard/ekstensi Anda. Jangan bagikan file .env ini.
- Gunakan bot ini khusus untuk notifikasi pribadi ke nomor Anda sendiri (3-5 kali sebulan) agar nomor pengirim tetap aman.
- Jika ingin bot menyala otomatis setiap laptop hidup di Windows, buat shortcut file MULAI_BOT.bat lalu taruh di folder Startup (tekan Win+R -> ketik: shell:startup).
`;
}

export async function generateLocalBotZipBlob(input: LocalBotBundleInput): Promise<Blob> {
  const safePort = Math.max(1024, Math.min(65535, Math.floor(input.port || 3100)));
  const zip = new JSZip();

  zip.file('package.json', buildPackageJson());
  zip.file('.env', buildEnvFile(safePort, input.botToken));
  zip.file('.gitignore', buildGitignore());
  zip.file('bot.mjs', buildBotMjs());
  zip.file('MULAI_BOT.bat', buildWindowsLauncher());
  zip.file('mulai-bot.sh', buildUnixLauncher(), { unixPermissions: '755' });
  zip.file('README_BOT.txt', buildReadme(safePort));

  return zip.generateAsync({ type: 'blob' });
}
