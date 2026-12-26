import type { ParserConfig, WebinarItem } from '../types/app';

export function isSafeHttpUrl(raw?: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return isSafeHttpUrl(trimmed) ? trimmed : undefined;
}

export function maskPhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 6) return digits ? '****' : 'Belum diisi';
  return `${digits.slice(0, 4)}••••${digits.slice(-3)}`;
}

export function generateRandomNtfyTopic(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let suffix = '';
  const values = new Uint32Array(10);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(values);
    for (let i = 0; i < values.length; i += 1) {
      suffix += chars[values[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 10; i += 1) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `pantaubangkom-${suffix}`;
}

export function computeWebinarKey(title: string, date: string): string {
  const normalized = `${title} ${date}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `wb-${(hash >>> 0).toString(36)}`;
}

export function renderMessageTemplate(template: string, webinar: Partial<WebinarItem>): string {
  const linkSafe = sanitizeUrl(webinar.link) || 'https://semestabangkom.id';
  return template
    .replace(/\{judul\}/g, webinar.title || 'Webinar Baru SemestaBangkom')
    .replace(/\{seri\}/g, webinar.series || '-')
    .replace(/\{tanggal\}/g, webinar.date || 'Lihat di halaman webinar')
    .replace(/\{jam\}/g, webinar.time || 'Lihat detail jadwal')
    .replace(/\{batas\}/g, webinar.registrationDeadline || 'Cek di SemestaBangkom')
    .replace(/\{link\}/g, linkSafe);
}

export function formatShortDateTime(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatDisplayDate(dateStr?: string): string {
  if (!dateStr) return 'Jadwal belum diisi';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return new Intl.DateTimeFormat('id-ID', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(dt);
  }
  return dateStr;
}

export function isUpcomingWebinar(webinar: WebinarItem): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(webinar.date)) return true;
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return webinar.date >= todayStr;
}

export function buildGoogleCalendarUrl(webinar: WebinarItem): string {
  const params = new URLSearchParams();
  params.set('action', 'TEMPLATE');
  params.set('text', webinar.title);
  const detailsParts = [
    webinar.series ? `Seri: ${webinar.series}` : '',
    webinar.time ? `Waktu: ${webinar.time}` : '',
    webinar.registrationDeadline ? `Batas daftar: ${webinar.registrationDeadline}` : '',
    sanitizeUrl(webinar.link) ? `Link: ${sanitizeUrl(webinar.link)}` : 'https://semestabangkom.id',
    webinar.notes ? `Catatan: ${webinar.notes}` : '',
  ].filter(Boolean);
  params.set('details', detailsParts.join('\n'));
  params.set('location', 'Online (SemestaBangkom)');

  if (/^\d{4}-\d{2}-\d{2}$/.test(webinar.date)) {
    const compact = webinar.date.replace(/-/g, '');
    const timeMatch = webinar.time?.match(/(\d{1,2})[:.](\d{2})/);
    if (timeMatch) {
      const startH = Number(timeMatch[1]);
      const startM = Number(timeMatch[2]);
      const endH = Math.min(23, startH + 2);
      const pad = (n: number) => String(n).padStart(2, '0');
      params.set('dates', `${compact}T${pad(startH)}${pad(startM)}00/${compact}T${pad(endH)}${pad(startM)}00`);
    } else {
      params.set('dates', `${compact}/${compact}`);
    }
  }
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadIcsFile(webinar: WebinarItem): void {
  const safeUid = `${webinar.id}@pantaubangkom.local`;
  const compactDate = /^\d{4}-\d{2}-\d{2}$/.test(webinar.date)
    ? webinar.date.replace(/-/g, '')
    : new Date().toISOString().slice(0, 10).replace(/-/g, '');

  const escapeIcs = (text: string) =>
    text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

  const desc = [
    webinar.series ? `Seri: ${webinar.series}` : '',
    webinar.time ? `Waktu: ${webinar.time}` : '',
    webinar.registrationDeadline ? `Batas daftar: ${webinar.registrationDeadline}` : '',
    sanitizeUrl(webinar.link) || 'https://semestabangkom.id',
  ]
    .filter(Boolean)
    .join('\n');

  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//PantauBangkom//Webinar Reminder//ID',
    'BEGIN:VEVENT',
    `UID:${safeUid}`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART;VALUE=DATE:${compactDate}`,
    `DTEND;VALUE=DATE:${compactDate}`,
    `SUMMARY:${escapeIcs(webinar.title)}`,
    `DESCRIPTION:${escapeIcs(desc)}`,
    'LOCATION:Online (SemestaBangkom)',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `webinar-${compactDate}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Safely parses pasted HTML using inert DOMParser (scripts never execute)
 * to test selector matching for SemestaBangkom webinar items.
 */
export function parseHtmlSnippetSafely(
  html: string,
  parser: ParserConfig
): { items: Array<{ title: string; date: string; posterUrl?: string; link?: string }>; error?: string } {
  if (!html.trim()) return { items: [] };
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const containers = Array.from(doc.querySelectorAll(parser.itemSelector || 'table tbody tr, .card, article'));
    const resolveSafeAbs = (rawAttr?: string | null): string | undefined => {
      if (!rawAttr) return undefined;
      try {
        const resolved = new URL(rawAttr.trim(), 'https://semestabangkom.id');
        return resolved.protocol === 'https:' || resolved.protocol === 'http:'
          ? resolved.toString()
          : undefined;
      } catch {
        return undefined;
      }
    };

    const items: Array<{ title: string; date: string; posterUrl?: string; link?: string }> = [];
    for (const el of containers.slice(0, 30)) {
      const titleEl = parser.titleSelector ? el.querySelector(parser.titleSelector) : null;
      const dateEl = parser.dateSelector ? el.querySelector(parser.dateSelector) : null;
      const posterEl = parser.posterSelector ? el.querySelector(parser.posterSelector) : null;
      const linkEl = parser.linkSelector ? el.querySelector(parser.linkSelector) : null;

      const titleText = (titleEl?.textContent || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 180);
      if (!titleText || titleText.length < 4) continue;

      const rawDate = (dateEl?.textContent || '').replace(/\s+/g, ' ').trim();
      const dateMatch = rawDate || (el.textContent || '').match(/\b(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des)[a-z]*\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{2}[/-]\d{2}[/-]\d{4})\b/i)?.[0] || '';

      const posterUrl = resolveSafeAbs(posterEl?.getAttribute('src') || posterEl?.getAttribute('data-src'));
      const link = resolveSafeAbs(linkEl?.getAttribute('href'));

      items.push({
        title: titleText,
        date: dateMatch || 'Perlu cek detail',
        posterUrl,
        link,
      });
    }

    return { items };
  } catch (err) {
    return {
      items: [],
      error: err instanceof Error ? err.message : 'Selector CSS tidak valid.',
    };
  }
}
