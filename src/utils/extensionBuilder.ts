import JSZip from 'jszip';
import type { NotificationConfig, ParserConfig, ScheduleConfig } from '../types/app';

export interface ExtensionBundleInput {
  schedule: ScheduleConfig;
  notifications: NotificationConfig;
  parser: ParserConfig;
  includeCredentials: boolean;
}

function createIconBlob(size: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Canvas tidak tersedia.'));
      return;
    }

    const r = Math.round(size * 0.22);
    ctx.fillStyle = '#0F766E';
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(size - r, 0);
    ctx.quadraticCurveTo(size, 0, size, r);
    ctx.lineTo(size, size - r);
    ctx.quadraticCurveTo(size, size, size - r, size);
    ctx.lineTo(r, size);
    ctx.quadraticCurveTo(0, size, 0, size - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.fill();

    // Minimal geometric bell/signal emblem
    ctx.fillStyle = '#FFFFFF';
    const cx = size / 2;
    const cy = size * 0.5;
    const bellW = size * 0.44;
    const bellH = size * 0.36;

    ctx.beginPath();
    ctx.arc(cx, cy - bellH * 0.12, bellW * 0.38, Math.PI, 0, false);
    ctx.lineTo(cx + bellW * 0.5, cy + bellH * 0.42);
    ctx.lineTo(cx - bellW * 0.5, cy + bellH * 0.42);
    ctx.closePath();
    ctx.fill();

    // Clapper dot
    ctx.beginPath();
    ctx.arc(cx, cy + bellH * 0.58, size * 0.08, 0, Math.PI * 2);
    ctx.fill();

    // Top ring
    ctx.beginPath();
    ctx.arc(cx, cy - bellH * 0.62, size * 0.055, 0, Math.PI * 2);
    ctx.fill();

    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Gagal membuat ikon ekstensi.'));
    }, 'image/png');
  });
}

function buildManifest(): string {
  return JSON.stringify(
    {
      manifest_version: 3,
      name: 'PantauBangkom — Pemantau Webinar',
      version: '1.0.0',
      description:
        'Memantau halaman webinar SemestaBangkom secara acak di jam kerja menggunakan sesi login Chrome Anda, dengan notifikasi Bot WA Lokal, CallMeBot, dan ntfy.',
      permissions: ['alarms', 'storage', 'notifications', 'offscreen'],
      host_permissions: [
        'https://semestabangkom.id/*',
        'https://api.callmebot.com/*',
        'https://ntfy.sh/*',
        'http://127.0.0.1/*',
        'http://localhost/*',
      ],
      background: {
        service_worker: 'background.js',
      },
      action: {
        default_popup: 'popup.html',
        default_title: 'PantauBangkom',
        default_icon: {
          '16': 'icons/icon-16.png',
          '48': 'icons/icon-48.png',
          '128': 'icons/icon-128.png',
        },
      },
      icons: {
        '16': 'icons/icon-16.png',
        '48': 'icons/icon-48.png',
        '128': 'icons/icon-128.png',
      },
      options_page: 'dashboard.html',
    },
    null,
    2
  );
}

function buildOffscreenHtml(): string {
  return `<!doctype html>
<html lang="id">
<head><meta charset="utf-8"><title>PantauBangkom Parser</title></head>
<body><script src="offscreen.js"></script></body>
</html>
`;
}

function buildOffscreenJs(): string {
  return `chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.action !== 'parseWebinarHtml') return false;

  try {
    const html = typeof msg.html === 'string' ? msg.html : '';
    const parserCfg = msg.parser || {};
    const baseUrl = typeof msg.baseUrl === 'string' ? msg.baseUrl : 'https://semestabangkom.id/';
    const finalUrl = typeof msg.finalUrl === 'string' ? msg.finalUrl : baseUrl;

    const doc = new DOMParser().parseFromString(html, 'text/html');
    const bodyText = (doc.body && doc.body.textContent ? doc.body.textContent : '').toLowerCase();
    const finalLower = finalUrl.toLowerCase();

    const hasGoogleLogin = Boolean(
      doc.querySelector('a[href*="google"], button[data-provider="google"], form[action*="login"], input[type="password"]')
    );
    const urlLooksLogin =
      finalLower.includes('/login') ||
      finalLower.includes('/auth') ||
      finalLower.includes('/signin') ||
      finalLower.includes('accounts.google.com');
    const textLooksLogin =
      (bodyText.includes('login') || bodyText.includes('masuk')) &&
      (bodyText.includes('google') || bodyText.includes('kata sandi') || bodyText.includes('password')) &&
      !finalLower.includes('monitor_webinar');

    if (urlLooksLogin || (hasGoogleLogin && textLooksLogin)) {
      sendResponse({ ok: true, sessionExpired: true, items: [] });
      return true;
    }

    const resolveSafe = (raw) => {
      if (!raw || typeof raw !== 'string') return '';
      try {
        const resolved = new URL(raw.trim(), baseUrl);
        return resolved.protocol === 'https:' || resolved.protocol === 'http:' ? resolved.toString() : '';
      } catch (_e) {
        return '';
      }
    };

    const stripToken = (rawUrl) => {
      if (!rawUrl) return '';
      try {
        const u = new URL(rawUrl);
        if (u.searchParams.has('token')) {
          u.searchParams.delete('token');
        }
        return u.toString();
      } catch (_e) {
        return rawUrl;
      }
    };

    const itemSel = parserCfg.itemSelector || 'table tbody tr, .card, article';
    const titleSel = parserCfg.titleSelector || 'h1, h2, h3, h4, .title, .card-title, td:nth-child(2)';
    const dateSel = parserCfg.dateSelector || 'time, .date, .tanggal, td:nth-child(3)';
    const posterSel = parserCfg.posterSelector || 'img';
    const linkSel = parserCfg.linkSelector || 'a[href]';

    let nodes = [];
    try {
      nodes = Array.from(doc.querySelectorAll(itemSel));
    } catch (_e) {
      nodes = Array.from(doc.querySelectorAll('table tbody tr, .card, article'));
    }

    const items = [];
    const seen = new Set();
    const dateRegex = /\\b(\\d{1,2}\\s+(?:Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des)[a-z]*\\s+\\d{4}|\\d{4}-\\d{2}-\\d{2}|\\d{2}[/-]\\d{2}[/-]\\d{4})\\b/i;

    for (const el of nodes.slice(0, 60)) {
      const titleEl = titleSel ? el.querySelector(titleSel) : null;
      const dateEl = dateSel ? el.querySelector(dateSel) : null;
      const posterEl = posterSel ? el.querySelector(posterSel) : null;
      const linkEl = linkSel ? el.querySelector(linkSel) : null;

      const rawTitle = (titleEl && titleEl.textContent ? titleEl.textContent : el.textContent || '')
        .replace(/\\s+/g, ' ')
        .trim()
        .slice(0, 180);

      if (!rawTitle || rawTitle.length < 6) continue;
      const lowerTitle = rawTitle.toLowerCase();
      if (lowerTitle === 'no' || lowerTitle === 'judul' || lowerTitle === 'aksi' || lowerTitle.includes('tidak ada data')) {
        continue;
      }

      const rawDate = (dateEl && dateEl.textContent ? dateEl.textContent : '').replace(/\\s+/g, ' ').trim();
      const fullText = (el.textContent || '').replace(/\\s+/g, ' ').trim();
      const detectedDate = rawDate || (fullText.match(dateRegex) ? fullText.match(dateRegex)[0] : '');
      const timeMatch = fullText.match(/\\b(\\d{1,2}[:.]\\d{2})\\s*(?:[-–]|s\\/d)?\\s*(\\d{1,2}[:.]\\d{2})?\\s*(WIB|WITA|WIT)?\\b/i);

      const posterUrl = resolveSafe(posterEl && (posterEl.getAttribute('src') || posterEl.getAttribute('data-src')));
      const rawLink = resolveSafe(linkEl && linkEl.getAttribute('href'));
      const cleanLink = stripToken(rawLink);

      const dedupKey = (rawTitle + '|' + detectedDate).toLowerCase();
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      items.push({
        title: rawTitle,
        date: detectedDate || new Date().toISOString().slice(0, 10),
        time: timeMatch ? timeMatch[0].trim() : '',
        posterUrl: posterUrl,
        link: cleanLink || 'https://semestabangkom.id/',
      });
    }

    sendResponse({ ok: true, sessionExpired: false, items });
  } catch (err) {
    sendResponse({ ok: false, error: err && err.message ? err.message : 'Gagal membaca HTML.' });
  }
  return true;
});
`;
}

function buildBackgroundJs(
  defaultSchedule: ScheduleConfig,
  defaultNotifications: NotificationConfig,
  defaultParser: ParserConfig
): string {
  const defaultsJson = JSON.stringify(
    {
      schedule: defaultSchedule,
      notifications: defaultNotifications,
      parser: defaultParser,
    },
    null,
    2
  );

  return `const ALARM_CHECK = 'pb_scheduled_check';
const ALARM_REFRESH = 'pb_daily_refresh';

const DEFAULT_SETTINGS = ${defaultsJson};

function pad2(n) {
  return String(Math.floor(n)).padStart(2, '0');
}

function randomInt(min, max) {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  if (hi <= lo) return lo;
  return lo + Math.floor(Math.random() * (hi - lo + 1));
}

function getTzParts(date, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  const weekdayShort = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(date);
  const map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    dateKey: parts.year + '-' + parts.month + '-' + parts.day,
    hour: Number(parts.hour === '24' ? 0 : parts.hour),
    minute: Number(parts.minute),
    dayOfWeek: map[weekdayShort] ?? date.getDay(),
    hhmm: pad2(Number(parts.hour === '24' ? 0 : parts.hour)) + ':' + pad2(Number(parts.minute)),
  };
}

function computeWebinarKey(title, date) {
  const normalized = (String(title) + ' ' + String(date))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return 'wb-' + (hash >>> 0).toString(36);
}

function maskPhone(phone) {
  const d = String(phone || '').replace(/\\D/g, '');
  if (d.length < 6) return d ? '****' : 'Belum diisi';
  return d.slice(0, 4) + '••••' + d.slice(-3);
}

function renderTemplate(template, webinar) {
  return String(template || 'Webinar Baru: {judul}')
    .replace(/\\{judul\\}/g, webinar.title || 'Webinar Baru')
    .replace(/\\{seri\\}/g, webinar.series || '-')
    .replace(/\\{tanggal\\}/g, webinar.date || '-')
    .replace(/\\{jam\\}/g, webinar.time || '-')
    .replace(/\\{batas\\}/g, webinar.registrationDeadline || 'Cek di SemestaBangkom')
    .replace(/\\{link\\}/g, webinar.link || 'https://semestabangkom.id');
}

function generateDailyTimes(schedule) {
  const startMin = schedule.startHour * 60 + schedule.startMinute;
  const endMin = schedule.endHour * 60 + schedule.endMinute;
  const span = Math.max(30, endMin - startMin);

  let count = 1;
  if (schedule.frequencyMode === 'always_2') count = 2;
  else if (schedule.frequencyMode === 'random_1_2') count = Math.random() < 0.5 ? 1 : 2;

  const toHHMM = (m) => pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);

  if (count === 1) {
    return [toHHMM(randomInt(startMin, endMin))];
  }
  const desiredGap = Math.max(30, Math.min(schedule.minGapMinutes || 120, Math.floor(span * 0.6)));
  const mid = startMin + Math.floor(span / 2);
  const halfGap = Math.floor(desiredGap / 2);
  const s1 = randomInt(startMin, Math.max(startMin + 10, mid - halfGap));
  const s2 = randomInt(Math.min(endMin - 10, mid + halfGap), endMin);
  return [s1, s2].sort((a, b) => a - b).map(toHHMM);
}

function buildDateFromLocalTime(targetDateKey, hhmm, timeZone) {
  const offsetMap = { 'Asia/Jakarta': '+07:00', 'Asia/Makassar': '+08:00', 'Asia/Jayapura': '+09:00' };
  const offset = offsetMap[timeZone] || '+07:00';
  return new Date(targetDateKey + 'T' + hhmm + ':00' + offset);
}

async function getState() {
  const data = await chrome.storage.local.get([
    'schedule',
    'notifications',
    'parser',
    'webinars',
    'logs',
    'runtime',
  ]);
  return {
    schedule: Object.assign({}, DEFAULT_SETTINGS.schedule, data.schedule || {}),
    notifications: Object.assign({}, DEFAULT_SETTINGS.notifications, data.notifications || {}),
    parser: Object.assign({}, DEFAULT_SETTINGS.parser, data.parser || {}),
    webinars: Array.isArray(data.webinars) ? data.webinars : [],
    logs: Array.isArray(data.logs) ? data.logs : [],
    runtime: data.runtime || {
      lastCheckAt: null,
      lastResult: 'Belum pernah mengecek',
      sessionStatus: 'unknown',
      lastExpiredAlertDate: null,
      todayKey: null,
      todaySlots: [],
      completedSlots: [],
      nextCheckAt: null,
    },
  };
}

async function appendLog(entry) {
  const { logs } = await getState();
  const next = [entry, ...logs].slice(0, 100);
  await chrome.storage.local.set({ logs: next });
}

async function ensureOffscreen() {
  const has = await chrome.offscreen.hasDocument();
  if (has) return;
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['DOM_PARSER'],
    justification: 'Membaca daftar webinar HTML dari SemestaBangkom secara aman tanpa mengeksekusi skrip.',
  });
}

async function sendWhatsApp(notifications, message, subject) {
  const phone = String(notifications.waPhone || '').replace(/\\D/g, '');
  const normPhone = phone.startsWith('0') ? '62' + phone.slice(1) : phone;
  if (!notifications.waEnabled || !normPhone) {
    return { skipped: true };
  }

  const provider = notifications.waProvider === 'callmebot' ? 'callmebot' : 'local_bot';

  if (provider === 'local_bot') {
    const baseUrl = String(notifications.localBotUrl || 'http://127.0.0.1:3100').replace(/\\/+$/, '');
    const botToken = String(notifications.localBotToken || '').trim();
    if (!/^http:\\/\\/(127\\.0\\.0\\.1|localhost)(:\\d+)?$/i.test(baseUrl)) {
      return { ok: false, error: 'URL Bot Lokal harus http://127.0.0.1:<port> atau http://localhost:<port>.' };
    }
    if (!botToken) {
      return { ok: false, error: 'Token Bot Lokal belum diisi.' };
    }
    try {
      const res = await fetch(baseUrl + '/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + botToken,
        },
        body: JSON.stringify({ phone: normPhone, message: message.slice(0, 1500) }),
      });
      const data = await res.json().catch(() => ({}));
      const ok = res.ok && data && data.ok;
      await appendLog({
        id: 'log-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        timestamp: new Date().toISOString(),
        channel: 'local_bot',
        recipientMasked: maskPhone(normPhone),
        subject,
        status: ok ? 'success' : 'failed',
        detail: ok ? (data.detail || 'Terkirim via Bot WA Lokal.') : (data.error || 'Gagal mengirim ke Bot WA Lokal.'),
      });
      return { ok, error: ok ? undefined : (data.error || 'Bot WA Lokal gagal mengirim.') };
    } catch (_err) {
      await appendLog({
        id: 'log-' + Date.now(),
        timestamp: new Date().toISOString(),
        channel: 'local_bot',
        recipientMasked: maskPhone(normPhone),
        subject,
        status: 'failed',
        detail: 'Tidak terhubung ke Bot WA Lokal (pastikan MULAI_BOT.bat sedang berjalan).',
      });
      return { ok: false, error: 'Bot WA Lokal belum berjalan.' };
    }
  }

  const apiKey = String(notifications.waApiKey || '').trim();
  if (!apiKey) {
    return { skipped: true };
  }

  const urlStr =
    'https://api.callmebot.com/whatsapp.php?phone=' +
    encodeURIComponent(normPhone) +
    '&text=' +
    encodeURIComponent(message.slice(0, 1500)) +
    '&apikey=' +
    encodeURIComponent(apiKey);

  try {
    const res = await fetch(urlStr, { method: 'GET' });
    const raw = (await res.text()).slice(0, 800);
    const plain = raw
      .replace(/<[^>]+>/g, ' ')
      .replace(/\\s+/g, ' ')
      .replaceAll(apiKey, '***')
      .replaceAll(normPhone, '***')
      .trim()
      .slice(0, 200);
    const bad = !res.ok || /invalid|error|wrong|not activated|not found|paused|blocked|limit/i.test(plain);
    await appendLog({
      id: 'log-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      timestamp: new Date().toISOString(),
      channel: 'whatsapp',
      recipientMasked: maskPhone(normPhone),
      subject,
      status: bad ? 'failed' : 'success',
      detail: plain ? 'CallMeBot: ' + plain : (bad ? 'CallMeBot menolak permintaan.' : 'Terkirim ke antrean CallMeBot.'),
    });
    return { ok: !bad, error: bad ? (plain || 'CallMeBot gagal mengirim.') : undefined };
  } catch (err) {
    await appendLog({
      id: 'log-' + Date.now(),
      timestamp: new Date().toISOString(),
      channel: 'whatsapp',
      recipientMasked: maskPhone(normPhone),
      subject,
      status: 'failed',
      detail: 'Gagal koneksi ke CallMeBot.',
    });
    return { ok: false, error: err && err.message ? err.message : 'Gagal koneksi.' };
  }
}

async function sendNtfy(notifications, title, message, clickUrl) {
  const topic = String(notifications.ntfyTopic || '').trim();
  if (!notifications.ntfyEnabled || !topic) {
    return { skipped: true };
  }
  try {
    const headers = {
      Title: title.slice(0, 120),
      'Content-Type': 'text/plain; charset=utf-8',
    };
    if (clickUrl && /^https?:\\/\\//i.test(clickUrl)) {
      headers.Click = clickUrl;
    }
    const res = await fetch('https://ntfy.sh/' + encodeURIComponent(topic), {
      method: 'POST',
      headers,
      body: message.slice(0, 1500),
    });
    await appendLog({
      id: 'log-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      timestamp: new Date().toISOString(),
      channel: 'ntfy',
      recipientMasked: 'ntfy.sh/' + topic.slice(0, 8) + '…',
      subject: title,
      status: res.ok ? 'success' : 'failed',
      detail: res.ok ? 'Terkirim ke ntfy.sh.' : 'HTTP ' + res.status + ' dari ntfy.sh.',
    });
    return { ok: res.ok };
  } catch (err) {
    await appendLog({
      id: 'log-' + Date.now(),
      timestamp: new Date().toISOString(),
      channel: 'ntfy',
      recipientMasked: 'ntfy.sh/' + topic.slice(0, 8) + '…',
      subject: title,
      status: 'failed',
      detail: 'Gagal koneksi ke ntfy.sh.',
    });
    return { ok: false, error: err && err.message ? err.message : 'Gagal koneksi.' };
  }
}

function sendChromeNotif(notifications, title, message) {
  if (!notifications.browserNotifEnabled) return;
  try {
    chrome.notifications.create('pb-' + Date.now(), {
      type: 'basic',
      iconUrl: 'icons/icon-128.png',
      title: title.slice(0, 80),
      message: message.slice(0, 220),
    });
  } catch (_e) {
    // ignore
  }
}

async function planNextCheck(options = {}) {
  const { schedule, runtime } = await getState();
  await chrome.alarms.clear(ALARM_CHECK);

  if (!schedule.enabled || !Array.isArray(schedule.activeDays) || schedule.activeDays.length === 0) {
    runtime.nextCheckAt = null;
    await chrome.storage.local.set({ runtime });
    return runtime;
  }

  const now = new Date();
  const tz = schedule.timezone || 'Asia/Jakarta';
  const nowParts = getTzParts(now, tz);
  const activeSet = new Set(schedule.activeDays);

  let todaySlots = runtime.todaySlots || [];
  let completedSlots = runtime.completedSlots || [];

  if (options.forceRegenerate || runtime.todayKey !== nowParts.dateKey) {
    todaySlots = activeSet.has(nowParts.dayOfWeek) ? generateDailyTimes(schedule) : [];
    completedSlots = [];
  }

  const startHHMM = pad2(schedule.startHour) + ':' + pad2(schedule.startMinute);
  const endHHMM = pad2(schedule.endHour) + ':' + pad2(schedule.endMinute);
  const inWorkWindow = activeSet.has(nowParts.dayOfWeek) && nowParts.hhmm >= startHHMM && nowParts.hhmm <= endHHMM;

  let targetWhen = null;

  // Find remaining slot today
  const pendingToday = todaySlots.filter((s) => !completedSlots.includes(s));
  const futureToday = pendingToday.find((s) => s > nowParts.hhmm);
  const missedToday = pendingToday.find((s) => s <= nowParts.hhmm);

  if (options.fromStartup && inWorkWindow && missedToday) {
    const delayMin = randomInt(schedule.bootDelayMin || 3, schedule.bootDelayMax || 12);
    targetWhen = new Date(now.getTime() + delayMin * 60 * 1000);
  } else if (futureToday) {
    targetWhen = buildDateFromLocalTime(nowParts.dateKey, futureToday, tz);
  } else {
    // Schedule first slot on the next active weekday
    for (let offset = 1; offset <= 10; offset += 1) {
      const nextDay = new Date(now.getTime() + offset * 24 * 60 * 60 * 1000);
      const nextParts = getTzParts(nextDay, tz);
      if (activeSet.has(nextParts.dayOfWeek)) {
        const nextDaySlots = generateDailyTimes(schedule);
        targetWhen = buildDateFromLocalTime(nextParts.dateKey, nextDaySlots[0], tz);
        break;
      }
    }
  }

  runtime.todayKey = nowParts.dateKey;
  runtime.todaySlots = todaySlots;
  runtime.completedSlots = completedSlots;
  runtime.nextCheckAt = targetWhen ? targetWhen.toISOString() : null;
  await chrome.storage.local.set({ runtime });

  if (targetWhen && targetWhen.getTime() > Date.now()) {
    chrome.alarms.create(ALARM_CHECK, { when: targetWhen.getTime() });
  }
  return runtime;
}

async function performCheck(triggerReason = 'auto') {
  const state = await getState();
  const { schedule, notifications, parser, webinars, runtime } = state;
  const now = new Date();
  const tz = schedule.timezone || 'Asia/Jakarta';
  const nowParts = getTzParts(now, tz);

  let html = '';
  let finalUrl = parser.targetUrl || 'https://semestabangkom.id/';

  try {
    let res = await fetch(parser.targetUrl || 'https://semestabangkom.id/', {
      method: 'GET',
      credentials: 'include',
      redirect: 'follow',
    });
    finalUrl = res.url || finalUrl;
    html = await res.text();

    await ensureOffscreen();
    let parsed = await chrome.runtime.sendMessage({
      action: 'parseWebinarHtml',
      html,
      baseUrl: finalUrl,
      finalUrl,
      parser,
    });

    if (parsed && parsed.sessionExpired && parser.fallbackUrl && parser.fallbackUrl !== parser.targetUrl) {
      res = await fetch(parser.fallbackUrl, {
        method: 'GET',
        credentials: 'include',
        redirect: 'follow',
      });
      finalUrl = res.url || finalUrl;
      html = await res.text();
      parsed = await chrome.runtime.sendMessage({
        action: 'parseWebinarHtml',
        html,
        baseUrl: finalUrl,
        finalUrl,
        parser,
      });
    }

    runtime.lastCheckAt = now.toISOString();

    if (!parsed || !parsed.ok) {
      runtime.lastResult = 'Gagal membaca halaman webinar.';
      await chrome.storage.local.set({ runtime });
      return { ok: false, error: runtime.lastResult };
    }

    if (parsed.sessionExpired) {
      runtime.sessionStatus = 'expired';
      runtime.lastResult = 'Sesi login SemestaBangkom habis. Silakan login ulang via Google di Chrome.';
      if (schedule.sessionExpiredAlert && runtime.lastExpiredAlertDate !== nowParts.dateKey) {
        runtime.lastExpiredAlertDate = nowParts.dateKey;
        const msg = 'Pengingat PantauBangkom: Sesi login SemestaBangkom habis. Buka https://semestabangkom.id di Chrome laptop dan klik login sekali lagi agar pemantauan berlanjut.';
        await sendWhatsApp(notifications, msg, 'Sesi Login Habis');
        await sendNtfy(notifications, 'Sesi SemestaBangkom Habis', msg, 'https://semestabangkom.id');
        sendChromeNotif(notifications, 'Sesi SemestaBangkom Habis', 'Silakan buka SemestaBangkom dan login ulang.');
      }
      await chrome.storage.local.set({ runtime });
      return { ok: true, sessionExpired: true, added: 0 };
    }

    runtime.sessionStatus = 'active';
    const existingKeys = new Set(webinars.map((w) => w.id));
    const newlyFound = [];

    for (const item of parsed.items || []) {
      const id = computeWebinarKey(item.title, item.date);
      if (existingKeys.has(id)) continue;
      existingKeys.add(id);
      const record = {
        id,
        title: item.title,
        date: item.date,
        time: item.time || '',
        posterUrl: item.posterUrl || '',
        link: item.link || 'https://semestabangkom.id',
        source: 'extension',
        detectedAt: now.toISOString(),
        notifiedAt: undefined,
      };
      newlyFound.push(record);
    }

    if (newlyFound.length > 0) {
      for (const wb of newlyFound) {
        const msg = renderTemplate(notifications.messageTemplate, wb);
        const waRes = await sendWhatsApp(notifications, msg, wb.title);
        const ntfyRes = await sendNtfy(notifications, 'Webinar Baru: ' + wb.title, msg, wb.link);
        sendChromeNotif(notifications, 'Webinar Baru SemestaBangkom', wb.title);
        if ((waRes && waRes.ok) || (ntfyRes && ntfyRes.ok)) {
          wb.notifiedAt = new Date().toISOString();
        }
      }
      const updated = [...newlyFound, ...webinars].slice(0, 200);
      await chrome.storage.local.set({ webinars: updated });
      runtime.lastResult = 'Ditemukan ' + newlyFound.length + ' webinar baru (' + triggerReason + ').';
    } else {
      runtime.lastResult = 'Tidak ada webinar baru (' + (parsed.items ? parsed.items.length : 0) + ' item terdeteksi).';
    }

    if (triggerReason === 'auto' && runtime.todayKey === nowParts.dateKey) {
      const nextCompleted = new Set(runtime.completedSlots || []);
      const missed = (runtime.todaySlots || []).find((s) => s <= nowParts.hhmm && !nextCompleted.has(s));
      if (missed) nextCompleted.add(missed);
      runtime.completedSlots = Array.from(nextCompleted);
    }

    await chrome.storage.local.set({ runtime });
    return { ok: true, sessionExpired: false, added: newlyFound.length, detected: (parsed.items || []).length };
  } catch (err) {
    runtime.lastCheckAt = now.toISOString();
    runtime.lastResult = 'Gagal terhubung ke semestabangkom.id.';
    await chrome.storage.local.set({ runtime });
    return { ok: false, error: err && err.message ? err.message : 'Gagal koneksi.' };
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(['schedule', 'notifications', 'parser']);
  const toSet = {};
  if (!existing.schedule) toSet.schedule = DEFAULT_SETTINGS.schedule;
  if (!existing.notifications) toSet.notifications = DEFAULT_SETTINGS.notifications;
  if (!existing.parser) toSet.parser = DEFAULT_SETTINGS.parser;
  if (Object.keys(toSet).length > 0) {
    await chrome.storage.local.set(toSet);
  }
  chrome.alarms.create(ALARM_REFRESH, { periodInMinutes: 360 });
  await planNextCheck({ forceRegenerate: true });
});

chrome.runtime.onStartup.addListener(async () => {
  await planNextCheck({ fromStartup: true });
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_CHECK) {
    await performCheck('auto');
    await planNextCheck();
  } else if (alarm.name === ALARM_REFRESH) {
    await planNextCheck();
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    if (!msg || !msg.action) {
      sendResponse({ ok: false });
      return;
    }
    if (msg.action === 'getState') {
      sendResponse({ ok: true, data: await getState() });
    } else if (msg.action === 'checkNow') {
      const res = await performCheck('manual');
      sendResponse(res);
    } else if (msg.action === 'reschedule') {
      const rt = await planNextCheck({ forceRegenerate: true });
      sendResponse({ ok: true, runtime: rt });
    } else if (msg.action === 'testWhatsapp') {
      const { notifications } = await getState();
      const text = 'Tes PantauBangkom: Koneksi WhatsApp CallMeBot berhasil aktif!';
      sendResponse(await sendWhatsApp(notifications, text, 'Tes Koneksi WA'));
    } else if (msg.action === 'testNtfy') {
      const { notifications } = await getState();
      const text = 'Tes PantauBangkom: Notifikasi push ntfy.sh berhasil aktif!';
      sendResponse(await sendNtfy(notifications, 'Tes PantauBangkom', text, 'https://semestabangkom.id'));
    } else {
      sendResponse({ ok: false });
    }
  })();
  return true;
});
`;
}

function buildPopupHtml(): string {
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <title>PantauBangkom</title>
  <style>
    body {
      width: 310px;
      margin: 0;
      padding: 16px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: #F5F6F8;
      color: #0F172A;
    }
    h1 { font-size: 16px; margin: 0 0 4px 0; font-weight: 700; }
    .sub { font-size: 12px; color: #64748B; margin: 0 0 12px 0; }
    .card {
      background: #FFFFFF;
      border: 1px solid #E2E6EC;
      border-radius: 10px;
      padding: 12px;
      margin-bottom: 12px;
    }
    .row { font-size: 12px; color: #475569; margin: 4px 0; display: flex; justify-content: space-between; gap: 8px; }
    .val { font-weight: 600; color: #0F172A; text-align: right; font-variant-numeric: tabular-nums; }
    .msg { font-size: 12px; color: #475569; margin: 8px 0 0 0; line-height: 1.4; }
    .actions { display: flex; gap: 8px; }
    button {
      flex: 1;
      padding: 8px 10px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      border: 1px solid transparent;
    }
    .primary { background: #0F766E; color: #FFFFFF; }
    .secondary { background: #FFFFFF; color: #0F172A; border-color: #CBD2DC; }
    button:disabled { opacity: 0.6; cursor: wait; }
  </style>
</head>
<body>
  <h1>PantauBangkom</h1>
  <p class="sub">Pemantau webinar SemestaBangkom lokal</p>
  <div class="card">
    <div class="row"><span>Sesi Login</span><span class="val" id="session">—</span></div>
    <div class="row"><span>Cek Berikutnya</span><span class="val" id="nextCheck">—</span></div>
    <div class="row"><span>Total Arsip</span><span class="val" id="count">0</span></div>
    <p class="msg" id="lastResult">Memuat...</p>
  </div>
  <div class="actions">
    <button class="primary" id="btnCheck">Cek Sekarang</button>
    <button class="secondary" id="btnDashboard">Dashboard</button>
  </div>
  <script src="popup.js"></script>
</body>
</html>
`;
}

function buildPopupJs(): string {
  return `function fmtTime(iso) {
  if (!iso) return 'Belum dijadwalkan';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('id-ID', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

async function refresh() {
  const res = await chrome.runtime.sendMessage({ action: 'getState' });
  if (!res || !res.ok) return;
  const { runtime, webinars } = res.data;
  const sMap = { active: 'Aktif', expired: 'Habis (Login Ulang)', unknown: 'Belum dicek' };
  document.getElementById('session').textContent = sMap[runtime.sessionStatus] || 'Belum dicek';
  document.getElementById('nextCheck').textContent = fmtTime(runtime.nextCheckAt);
  document.getElementById('count').textContent = String((webinars || []).length);
  document.getElementById('lastResult').textContent = runtime.lastResult || 'Siap memantau sesuai jadwal acak.';
}

document.getElementById('btnCheck').addEventListener('click', async () => {
  const btn = document.getElementById('btnCheck');
  btn.disabled = true;
  btn.textContent = 'Mengecek...';
  await chrome.runtime.sendMessage({ action: 'checkNow' });
  btn.disabled = false;
  btn.textContent = 'Cek Sekarang';
  await refresh();
});

document.getElementById('btnDashboard').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
});

refresh();
`;
}

function buildDashboardHtml(): string {
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>PantauBangkom — Dashboard Lokal</title>
  <link rel="stylesheet" href="dashboard.css">
</head>
<body>
  <div class="shell">
    <header class="topbar">
      <div>
        <h1>PantauBangkom</h1>
        <p class="subtitle">Dashboard lokal di Chrome · Tanpa server &amp; tanpa IP publik</p>
      </div>
      <div class="top-actions">
        <button id="btnExport" class="btn secondary">Ekspor JSON</button>
        <button id="btnCheckNow" class="btn primary">Cek Sekarang</button>
      </div>
    </header>

    <div id="toast" class="toast" hidden></div>

    <section class="stats">
      <div class="stat">
        <span class="label">Status Sesi Login</span>
        <strong id="statSession">—</strong>
      </div>
      <div class="stat">
        <span class="label">Cek Acak Berikutnya</span>
        <strong id="statNext" class="mono">—</strong>
      </div>
      <div class="stat">
        <span class="label">Slot Hari Ini</span>
        <strong id="statToday" class="mono">—</strong>
      </div>
      <div class="stat">
        <span class="label">Webinar Tersimpan</span>
        <strong id="statCount" class="mono">0</strong>
      </div>
    </section>

    <p id="lastResultBanner" class="banner">Memuat status...</p>

    <div class="grid">
      <section class="panel">
        <div class="panel-head">
          <h2>Arsip Webinar Terdeteksi</h2>
          <button id="btnClearWebinars" class="btn ghost">Kosongkan Arsip</button>
        </div>
        <div id="webinarList" class="list"></div>
      </section>

      <section class="panel">
        <h2>Pengaturan WhatsApp &amp; ntfy</h2>
        <form id="notifForm" class="form">
          <label>
            <input type="checkbox" id="waEnabled"> Aktifkan Notifikasi WhatsApp
          </label>
          <label class="field">Metode Pengiriman WA
            <select id="waProvider">
              <option value="local_bot">Bot WA Lokal (Nomor Kedua di Laptop)</option>
              <option value="callmebot">CallMeBot (Cadangan)</option>
            </select>
          </label>
          <label class="field">Nomor WA Penerima Utama (tanpa +, contoh 6283834348889)
            <input type="text" id="waPhone" placeholder="6283834348889">
          </label>
          <label class="field">Alamat Bot WA Lokal
            <input type="text" id="localBotUrl" placeholder="http://127.0.0.1:3100">
          </label>
          <label class="field">Token Bot Lokal (dari file .env)
            <input type="password" id="localBotToken" placeholder="BOT_TOKEN">
          </label>
          <label class="field">API Key CallMeBot (opsional bila pakai CallMeBot)
            <input type="password" id="waApiKey" placeholder="Masukkan API key">
          </label>
          <label>
            <input type="checkbox" id="ntfyEnabled"> Aktifkan Cadangan ntfy.sh
          </label>
          <label class="field">Topik ntfy.sh
            <input type="text" id="ntfyTopic" placeholder="pantaubangkom-acak">
          </label>
          <label class="field">Template Pesan
            <textarea id="messageTemplate" rows="4"></textarea>
          </label>
          <div class="form-actions">
            <button type="submit" class="btn primary">Simpan Notifikasi</button>
            <button type="button" id="btnTestWa" class="btn secondary">Tes WA</button>
            <button type="button" id="btnTestNtfy" class="btn secondary">Tes ntfy</button>
          </div>
        </form>
      </section>
    </div>

    <div class="grid">
      <section class="panel">
        <h2>Jadwal Acak Jam Kerja</h2>
        <form id="scheduleForm" class="form">
          <label><input type="checkbox" id="schedEnabled"> Aktifkan pengecekan otomatis</label>
          <div class="row-2">
            <label class="field">Jam Mulai (0–23)
              <input type="number" id="startHour" min="0" max="23">
            </label>
            <label class="field">Jam Selesai (0–23)
              <input type="number" id="endHour" min="0" max="23">
            </label>
          </div>
          <label class="field">Frekuensi Harian
            <select id="frequencyMode">
              <option value="random_1_2">Acak 1× atau 2× per hari</option>
              <option value="always_1">Selalu 1× per hari</option>
              <option value="always_2">Selalu 2× per hari</option>
            </select>
          </label>
          <label><input type="checkbox" id="sessionExpiredAlert"> Kirim notif jika sesi login habis</label>
          <div class="form-actions">
            <button type="submit" class="btn primary">Simpan &amp; Acak Ulang</button>
          </div>
        </form>
      </section>

      <section class="panel">
        <h2>Riwayat Pengiriman</h2>
        <div id="logList" class="logs"></div>
      </section>
    </div>
  </div>
  <script src="dashboard.js"></script>
</body>
</html>
`;
}

function buildDashboardCss(): string {
  return `* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: #F5F6F8;
  color: #0F172A;
}
.shell { max-width: 1120px; margin: 0 auto; padding: 24px; }
.topbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
h1 { margin: 0; font-size: 24px; font-weight: 700; }
h2 { margin: 0 0 12px 0; font-size: 16px; font-weight: 600; }
.subtitle { margin: 4px 0 0 0; font-size: 13px; color: #64748B; }
.top-actions { display: flex; gap: 8px; }
.btn {
  padding: 9px 14px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid transparent;
  white-space: nowrap;
}
.btn.primary { background: #0F766E; color: #FFFFFF; }
.btn.secondary { background: #FFFFFF; color: #0F172A; border-color: #CBD2DC; }
.btn.ghost { background: transparent; color: #64748B; border-color: #E2E6EC; font-size: 12px; padding: 6px 10px; }
.btn:disabled { opacity: 0.6; cursor: wait; }
.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin-bottom: 12px; }
.stat { background: #FFFFFF; border: 1px solid #E2E6EC; border-radius: 10px; padding: 14px 16px; }
.stat .label { display: block; font-size: 12px; color: #64748B; margin-bottom: 6px; }
.stat strong { font-size: 16px; color: #0F172A; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
.banner { background: #FFFFFF; border: 1px solid #E2E6EC; border-radius: 10px; padding: 12px 16px; font-size: 13px; color: #475569; margin: 0 0 18px 0; }
.toast { background: #0F766E; color: #FFFFFF; padding: 10px 14px; border-radius: 8px; font-size: 13px; margin-bottom: 14px; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 16px; margin-bottom: 16px; }
.panel { background: #FFFFFF; border: 1px solid #E2E6EC; border-radius: 12px; padding: 18px; }
.panel-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 12px; }
.panel-head h2 { margin: 0; }
.list { display: flex; flex-direction: column; gap: 10px; max-height: 440px; overflow-y: auto; }
.wb-item { border: 1px solid #E2E6EC; border-radius: 8px; padding: 12px; display: flex; gap: 12px; }
.wb-poster { width: 56px; height: 72px; object-fit: cover; border-radius: 6px; background: #F0F2F5; flex-shrink: 0; }
.wb-title { font-size: 14px; font-weight: 600; margin: 0 0 4px 0; }
.wb-meta { font-size: 12px; color: #64748B; margin: 0 0 6px 0; }
.wb-link { font-size: 12px; color: #0F766E; text-decoration: none; font-weight: 600; }
.form { display: flex; flex-direction: column; gap: 10px; font-size: 13px; }
.field { display: flex; flex-direction: column; gap: 4px; color: #475569; }
input[type="text"], input[type="password"], input[type="number"], select, textarea {
  padding: 8px 10px; border: 1px solid #CBD2DC; border-radius: 8px; font-size: 13px; font-family: inherit;
}
.row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.form-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.logs { display: flex; flex-direction: column; gap: 8px; max-height: 300px; overflow-y: auto; }
.log-row { border-bottom: 1px solid #F0F2F5; padding-bottom: 8px; font-size: 12px; }
.empty { font-size: 13px; color: #64748B; padding: 12px 0; }
`;
}

function buildDashboardJs(): string {
  return `let currentState = null;

function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.hidden = false;
  setTimeout(() => { el.hidden = true; }, 3500);
}

function safeUrl(raw) {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : '';
  } catch (_e) {
    return '';
  }
}

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('id-ID', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function render(state) {
  currentState = state;
  const { runtime, webinars, logs, notifications, schedule } = state;

  const sMap = { active: 'Aktif', expired: 'Habis — Login Ulang', unknown: 'Belum Dicek' };
  document.getElementById('statSession').textContent = sMap[runtime.sessionStatus] || 'Belum Dicek';
  document.getElementById('statNext').textContent = fmtDate(runtime.nextCheckAt);
  document.getElementById('statToday').textContent = (runtime.todaySlots && runtime.todaySlots.length)
    ? runtime.todaySlots.join(', ')
    : 'Libur / selesai';
  document.getElementById('statCount').textContent = String((webinars || []).length);
  document.getElementById('lastResultBanner').textContent =
    (runtime.lastCheckAt ? 'Cek terakhir ' + fmtDate(runtime.lastCheckAt) + ' · ' : '') +
    (runtime.lastResult || 'Belum ada hasil pengecekan.');

  // Fill forms
  document.getElementById('waEnabled').checked = Boolean(notifications.waEnabled);
  document.getElementById('waProvider').value = notifications.waProvider === 'callmebot' ? 'callmebot' : 'local_bot';
  document.getElementById('waPhone').value = notifications.waPhone || '';
  document.getElementById('localBotUrl').value = notifications.localBotUrl || 'http://127.0.0.1:3100';
  document.getElementById('localBotToken').value = notifications.localBotToken || '';
  document.getElementById('waApiKey').value = notifications.waApiKey || '';
  document.getElementById('ntfyEnabled').checked = Boolean(notifications.ntfyEnabled);
  document.getElementById('ntfyTopic').value = notifications.ntfyTopic || '';
  document.getElementById('messageTemplate').value = notifications.messageTemplate || '';

  document.getElementById('schedEnabled').checked = Boolean(schedule.enabled);
  document.getElementById('startHour').value = String(schedule.startHour ?? 7);
  document.getElementById('endHour').value = String(schedule.endHour ?? 16);
  document.getElementById('frequencyMode').value = schedule.frequencyMode || 'random_1_2';
  document.getElementById('sessionExpiredAlert').checked = Boolean(schedule.sessionExpiredAlert);

  // Render webinars safely using createElement / textContent
  const listEl = document.getElementById('webinarList');
  listEl.textContent = '';
  if (!webinars || webinars.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'Belum ada webinar terdeteksi. Klik "Cek Sekarang" saat sudah login ke SemestaBangkom di Chrome.';
    listEl.appendChild(empty);
  } else {
    for (const wb of webinars) {
      const card = document.createElement('div');
      card.className = 'wb-item';
      const posterSafe = safeUrl(wb.posterUrl);
      if (posterSafe) {
        const img = document.createElement('img');
        img.className = 'wb-poster';
        img.src = posterSafe;
        img.alt = wb.title || 'Poster webinar';
        img.referrerPolicy = 'no-referrer';
        img.onerror = () => { img.style.display = 'none'; };
        card.appendChild(img);
      }
      const info = document.createElement('div');
      const title = document.createElement('p');
      title.className = 'wb-title';
      title.textContent = wb.title || 'Webinar SemestaBangkom';
      const meta = document.createElement('p');
      meta.className = 'wb-meta';
      meta.textContent = (wb.date || '-') + (wb.time ? ' · ' + wb.time : '') + (wb.notifiedAt ? ' · Sudah dinotif' : ' · Tersimpan');
      info.appendChild(title);
      info.appendChild(meta);
      const linkSafe = safeUrl(wb.link);
      if (linkSafe) {
        const a = document.createElement('a');
        a.className = 'wb-link';
        a.href = linkSafe;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = 'Buka Halaman Webinar';
        info.appendChild(a);
      }
      card.appendChild(info);
      listEl.appendChild(card);
    }
  }

  // Render logs safely
  const logEl = document.getElementById('logList');
  logEl.textContent = '';
  if (!logs || logs.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'Belum ada riwayat pengiriman notifikasi.';
    logEl.appendChild(empty);
  } else {
    for (const entry of logs.slice(0, 30)) {
      const row = document.createElement('div');
      row.className = 'log-row';
      const top = document.createElement('div');
      top.textContent = fmtDate(entry.timestamp) + ' · ' + (entry.channel || '').toUpperCase() + ' · ' + (entry.status === 'success' ? 'Berhasil' : 'Gagal');
      const desc = document.createElement('div');
      desc.style.color = '#64748B';
      desc.textContent = (entry.subject || '') + ' — ' + (entry.detail || '');
      row.appendChild(top);
      row.appendChild(desc);
      logEl.appendChild(row);
    }
  }
}

async function loadState() {
  const res = await chrome.runtime.sendMessage({ action: 'getState' });
  if (res && res.ok) render(res.data);
}

document.getElementById('btnCheckNow').addEventListener('click', async () => {
  const btn = document.getElementById('btnCheckNow');
  btn.disabled = true;
  btn.textContent = 'Mengecek...';
  const res = await chrome.runtime.sendMessage({ action: 'checkNow' });
  btn.disabled = false;
  btn.textContent = 'Cek Sekarang';
  toast(res && res.sessionExpired ? 'Sesi login habis — buka SemestaBangkom di Chrome.' : 'Pengecekan selesai.');
  await loadState();
});

document.getElementById('btnClearWebinars').addEventListener('click', async () => {
  await chrome.storage.local.set({ webinars: [] });
  toast('Arsip lokal dikosongkan.');
  await loadState();
});

document.getElementById('btnExport').addEventListener('click', () => {
  if (!currentState) return;
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    webinars: currentState.webinars || [],
    logs: currentState.logs || [],
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'pantaubangkom-export.json';
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById('notifForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nextNotif = Object.assign({}, currentState ? currentState.notifications : {}, {
    waEnabled: document.getElementById('waEnabled').checked,
    waProvider: document.getElementById('waProvider').value,
    waPhone: document.getElementById('waPhone').value.trim(),
    localBotUrl: document.getElementById('localBotUrl').value.trim(),
    localBotToken: document.getElementById('localBotToken').value.trim(),
    waApiKey: document.getElementById('waApiKey').value.trim(),
    ntfyEnabled: document.getElementById('ntfyEnabled').checked,
    ntfyTopic: document.getElementById('ntfyTopic').value.trim(),
    messageTemplate: document.getElementById('messageTemplate').value,
  });
  await chrome.storage.local.set({ notifications: nextNotif });
  toast('Pengaturan notifikasi disimpan.');
  await loadState();
});

document.getElementById('btnTestWa').addEventListener('click', async () => {
  await chrome.storage.local.set({
    notifications: Object.assign({}, currentState ? currentState.notifications : {}, {
      waEnabled: document.getElementById('waEnabled').checked,
      waProvider: document.getElementById('waProvider').value,
      waPhone: document.getElementById('waPhone').value.trim(),
      localBotUrl: document.getElementById('localBotUrl').value.trim(),
      localBotToken: document.getElementById('localBotToken').value.trim(),
      waApiKey: document.getElementById('waApiKey').value.trim(),
    }),
  });
  const res = await chrome.runtime.sendMessage({ action: 'testWhatsapp' });
  toast(res && res.ok ? 'Tes WA berhasil dikirim!' : ('Tes WA gagal: ' + ((res && res.error) || 'cek pengaturan bot/API key.')));
  await loadState();
});

document.getElementById('btnTestNtfy').addEventListener('click', async () => {
  await chrome.storage.local.set({
    notifications: Object.assign({}, currentState ? currentState.notifications : {}, {
      ntfyEnabled: document.getElementById('ntfyEnabled').checked,
      ntfyTopic: document.getElementById('ntfyTopic').value.trim(),
    }),
  });
  const res = await chrome.runtime.sendMessage({ action: 'testNtfy' });
  toast(res && res.ok ? 'Tes ntfy terkirim!' : 'Tes ntfy gagal — cek nama topik.');
  await loadState();
});

document.getElementById('scheduleForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nextSched = Object.assign({}, currentState ? currentState.schedule : {}, {
    enabled: document.getElementById('schedEnabled').checked,
    startHour: Number(document.getElementById('startHour').value || 7),
    endHour: Number(document.getElementById('endHour').value || 16),
    frequencyMode: document.getElementById('frequencyMode').value,
    sessionExpiredAlert: document.getElementById('sessionExpiredAlert').checked,
  });
  await chrome.storage.local.set({ schedule: nextSched });
  await chrome.runtime.sendMessage({ action: 'reschedule' });
  toast('Jadwal acak diperbarui.');
  await loadState();
});

loadState();
`;
}

function buildReadme(): string {
  return `PANDUAN PEMASANGAN EKSTENSI PANTAUBANGKOM (100% LOKAL DI CHROME)
==============================================================

Ekstensi ini berjalan mandiri langsung di browser Chrome laptop/PC Anda.
Tidak perlu server, tidak perlu Node.js, dan tidak perlu IP publik.

Langkah Pemasangan:
1. Ekstrak file ZIP ini ke folder permanen di laptop Anda (misal: Documents/PantauBangkom).
   Jangan hapus folder tersebut selama ekstensi digunakan.
2. Buka Google Chrome, lalu ketik alamat: chrome://extensions
3. Aktifkan sakelar "Developer mode" (Mode pengembang) di pojok kanan atas.
4. Klik tombol "Load unpacked" (Muat yang belum dibongkar).
5. Pilih folder hasil ekstrak yang berisi file manifest.json.
6. Klik ikon puzzle di pojok kanan atas Chrome -> sematkan (Pin) "PantauBangkom".

Cara Kerja:
- Pastikan Anda sudah login sekali ke https://semestabangkom.id menggunakan tombol Google di Chrome tersebut.
- Ekstensi akan otomatis mengecek secara acak (Senin-Jumat, jam kerja, 1x atau 2x sehari).
- Jika sesi login suatu hari habis, ekstensi otomatis mengirim 1 pengingat ke WhatsApp/ntfy Anda.
- Token dinamis (?token=...) TIDAK pernah disimpan permanen — ekstensi otomatis mengikuti redirect terbaru dari SemestaBangkom.
- Anda bisa mengklik ikon ekstensi -> "Dashboard" kapan saja untuk melihat arsip, mengubah nomor WA/API Key CallMeBot, mengetes notifikasi, atau Ekspor JSON.
`;
}

export async function generateExtensionZipBlob(input: ExtensionBundleInput): Promise<Blob> {
  const zip = new JSZip();

  const bundledNotifications: NotificationConfig = input.includeCredentials
    ? input.notifications
    : {
        ...input.notifications,
        waPhone: '',
        waApiKey: '',
        localBotToken: '',
      };

  zip.file('manifest.json', buildManifest());
  zip.file('offscreen.html', buildOffscreenHtml());
  zip.file('offscreen.js', buildOffscreenJs());
  zip.file('background.js', buildBackgroundJs(input.schedule, bundledNotifications, input.parser));
  zip.file('popup.html', buildPopupHtml());
  zip.file('popup.js', buildPopupJs());
  zip.file('dashboard.html', buildDashboardHtml());
  zip.file('dashboard.css', buildDashboardCss());
  zip.file('dashboard.js', buildDashboardJs());
  zip.file('README_PASANG.txt', buildReadme());

  const [icon16, icon48, icon128] = await Promise.all([
    createIconBlob(16),
    createIconBlob(48),
    createIconBlob(128),
  ]);
  zip.file('icons/icon-16.png', icon16);
  zip.file('icons/icon-48.png', icon48);
  zip.file('icons/icon-128.png', icon128);

  return zip.generateAsync({ type: 'blob' });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
