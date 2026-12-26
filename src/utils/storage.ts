import type {
  NotificationConfig,
  NotificationLog,
  ParserConfig,
  ScheduleConfig,
  WebinarItem,
} from '../types/app';
import { generateRandomNtfyTopic } from './formatter';

const KEYS = {
  webinars: 'pantaubangkom.webinars.v1',
  schedule: 'pantaubangkom.schedule.v1',
  notifications: 'pantaubangkom.notifications.v1',
  parser: 'pantaubangkom.parser.v1',
  logs: 'pantaubangkom.logs.v1',
};

export const DEFAULT_SCHEDULE_CONFIG: ScheduleConfig = {
  enabled: true,
  activeDays: [1, 2, 3, 4, 5], // Senin - Jumat
  startHour: 7,
  startMinute: 0,
  endHour: 16,
  endMinute: 0,
  frequencyMode: 'random_1_2',
  minGapMinutes: 150,
  bootDelayMin: 3,
  bootDelayMax: 12,
  timezone: 'Asia/Jakarta',
  sessionExpiredAlert: true,
};

export function generateLocalBotToken(): string {
  const bytes = new Uint8Array(18);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const DEFAULT_NOTIFICATION_CONFIG: NotificationConfig = {
  waEnabled: true,
  waProvider: 'local_bot',
  waPhone: '',
  waApiKey: '',
  localBotUrl: 'http://127.0.0.1:3100',
  localBotToken: generateLocalBotToken(),
  ntfyEnabled: false,
  ntfyTopic: generateRandomNtfyTopic(),
  browserNotifEnabled: true,
  messageTemplate:
    'Webinar Baru SemestaBangkom\n\nJudul: {judul}\nTanggal: {tanggal}\nWaktu: {jam}\nBatas daftar: {batas}\n\nCek di: {link}',
};

export const DEFAULT_PARSER_CONFIG: ParserConfig = {
  targetUrl: 'https://semestabangkom.id/',
  fallbackUrl: 'https://semestabangkom.id/member/monitor_webinar/data_webinar',
  itemSelector: 'table tbody tr, .card, article',
  titleSelector: 'h1, h2, h3, h4, .title, .card-title, td:nth-child(2)',
  dateSelector: 'time, .date, .tanggal, td:nth-child(3)',
  posterSelector: 'img',
  linkSelector: 'a[href]',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    if (parsed === null || parsed === undefined) return fallback;
    return parsed;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadWebinars(): WebinarItem[] {
  const data = readJson<WebinarItem[]>(KEYS.webinars, []);
  return Array.isArray(data) ? data : [];
}

export function saveWebinars(items: WebinarItem[]): void {
  writeJson(KEYS.webinars, items);
}

export function loadScheduleConfig(): ScheduleConfig {
  const saved = readJson<Partial<ScheduleConfig>>(KEYS.schedule, {});
  return { ...DEFAULT_SCHEDULE_CONFIG, ...saved };
}

export function saveScheduleConfig(config: ScheduleConfig): void {
  writeJson(KEYS.schedule, config);
}

export function loadNotificationConfig(): NotificationConfig {
  const saved = readJson<Partial<NotificationConfig>>(KEYS.notifications, {});
  return {
    ...DEFAULT_NOTIFICATION_CONFIG,
    ...saved,
    waProvider: saved.waProvider === 'callmebot' ? 'callmebot' : 'local_bot',
    localBotUrl: saved.localBotUrl || DEFAULT_NOTIFICATION_CONFIG.localBotUrl,
    localBotToken: saved.localBotToken || generateLocalBotToken(),
    ntfyTopic: saved.ntfyTopic || DEFAULT_NOTIFICATION_CONFIG.ntfyTopic,
  };
}

export function saveNotificationConfig(config: NotificationConfig): void {
  writeJson(KEYS.notifications, config);
}

export function loadParserConfig(): ParserConfig {
  const saved = readJson<Partial<ParserConfig>>(KEYS.parser, {});
  return { ...DEFAULT_PARSER_CONFIG, ...saved };
}

export function saveParserConfig(config: ParserConfig): void {
  writeJson(KEYS.parser, config);
}

export function loadNotificationLogs(): NotificationLog[] {
  const data = readJson<NotificationLog[]>(KEYS.logs, []);
  return Array.isArray(data) ? data.slice(0, 100) : [];
}

export function saveNotificationLogs(logs: NotificationLog[]): void {
  writeJson(KEYS.logs, logs.slice(0, 100));
}
