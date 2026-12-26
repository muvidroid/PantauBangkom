export type NavTab = 'overview' | 'webinars' | 'schedule' | 'notifications' | 'extension';

export type FrequencyMode = 'random_1_2' | 'always_1' | 'always_2';

export type TimezoneId = 'Asia/Jakarta' | 'Asia/Makassar' | 'Asia/Jayapura';

export interface WebinarItem {
  id: string;
  title: string;
  series?: string;
  date: string; // YYYY-MM-DD or display text
  time?: string; // e.g. "08:30 - 11:00 WIB"
  registrationDeadline?: string;
  link?: string;
  posterUrl?: string;
  notes?: string;
  source: 'extension' | 'manual' | 'import';
  notifiedAt?: string; // ISO string when sent
  detectedAt: string; // ISO string when captured
}

export interface ScheduleConfig {
  enabled: boolean;
  activeDays: number[]; // 1=Mon ... 5=Fri, 6=Sat, 0=Sun
  startHour: number; // 0..23
  startMinute: number; // 0..59
  endHour: number; // 0..23
  endMinute: number; // 0..59
  frequencyMode: FrequencyMode;
  minGapMinutes: number; // Minimum gap between 2 checks on the same day
  bootDelayMin: number; // Min minutes delay after Chrome boots during work hours
  bootDelayMax: number; // Max minutes delay after Chrome boots during work hours
  timezone: TimezoneId;
  sessionExpiredAlert: boolean;
}

export type WaProvider = 'local_bot' | 'callmebot';

export interface NotificationConfig {
  waEnabled: boolean;
  waProvider: WaProvider;
  waPhone: string; // recipient main WA number (international digits e.g. 6283834348889)
  waApiKey: string; // CallMeBot API key (optional fallback)
  localBotUrl: string; // e.g. http://127.0.0.1:3100
  localBotToken: string; // local Bearer token generated for security
  ntfyEnabled: boolean;
  ntfyTopic: string;
  browserNotifEnabled: boolean;
  messageTemplate: string;
}

export interface ParserConfig {
  targetUrl: string;
  fallbackUrl: string;
  itemSelector: string;
  titleSelector: string;
  dateSelector: string;
  posterSelector: string;
  linkSelector: string;
}

export interface NotificationLog {
  id: string;
  timestamp: string; // ISO string
  channel: 'whatsapp' | 'local_bot' | 'ntfy' | 'browser';
  recipientMasked: string;
  subject: string;
  status: 'success' | 'failed';
  detail: string;
}

export interface PlannedDaySchedule {
  dateKey: string; // YYYY-MM-DD
  dayLabel: string; // e.g. "Senin"
  displayDate: string; // e.g. "28 Des 2026"
  isActiveDay: boolean;
  slots: string[]; // e.g. ["08:42", "14:17"]
  modeUsed: '1x' | '2x' | 'off';
}

export interface ExtensionExportData {
  version: number;
  exportedAt: string;
  webinars: WebinarItem[];
  logs?: NotificationLog[];
  schedule?: ScheduleConfig;
  parser?: ParserConfig;
}
