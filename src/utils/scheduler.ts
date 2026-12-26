import type { PlannedDaySchedule, ScheduleConfig, TimezoneId } from '../types/app';

export const DAY_OPTIONS: Array<{ value: number; short: string; label: string }> = [
  { value: 1, short: 'Sen', label: 'Senin' },
  { value: 2, short: 'Sel', label: 'Selasa' },
  { value: 3, short: 'Rab', label: 'Rabu' },
  { value: 4, short: 'Kam', label: 'Kamis' },
  { value: 5, short: 'Jum', label: 'Jumat' },
  { value: 6, short: 'Sab', label: 'Sabtu' },
  { value: 0, short: 'Min', label: 'Minggu' },
];

export const TIMEZONE_OPTIONS: Array<{ value: TimezoneId; label: string; short: string }> = [
  { value: 'Asia/Jakarta', label: 'WIB (Asia/Jakarta)', short: 'WIB' },
  { value: 'Asia/Makassar', label: 'WITA (Asia/Makassar)', short: 'WITA' },
  { value: 'Asia/Jayapura', label: 'WIT (Asia/Jayapura)', short: 'WIT' },
];

export function getTimezoneShort(tz: TimezoneId): string {
  return TIMEZONE_OPTIONS.find((item) => item.value === tz)?.short ?? 'WIB';
}

export function pad2(num: number): string {
  return String(Math.floor(num)).padStart(2, '0');
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  return `${pad2(Math.floor(clamped / 60))}:${pad2(clamped % 60)}`;
}

export function toDateKey(date: Date, timezone: TimezoneId): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

export function getDayParts(date: Date, timezone: TimezoneId): { dayOfWeek: number; dayLabel: string; displayDate: string } {
  const dayLabel = new Intl.DateTimeFormat('id-ID', {
    timeZone: timezone,
    weekday: 'long',
  }).format(date);
  const displayDate = new Intl.DateTimeFormat('id-ID', {
    timeZone: timezone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);

  const shortEn = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
  }).format(date);
  const map: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return {
    dayOfWeek: map[shortEn] ?? date.getDay(),
    dayLabel: dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1),
    displayDate,
  };
}

function randomInt(min: number, max: number): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  if (hi <= lo) return lo;
  return lo + Math.floor(Math.random() * (hi - lo + 1));
}

export function generateDailySlots(config: ScheduleConfig): { slots: string[]; modeUsed: '1x' | '2x' | 'off' } {
  const startMin = config.startHour * 60 + config.startMinute;
  const endMin = config.endHour * 60 + config.endMinute;
  const span = endMin - startMin;

  if (span < 30) {
    return { slots: [formatMinutesToHHMM(startMin)], modeUsed: '1x' };
  }

  let checkCount = 1;
  if (config.frequencyMode === 'always_2') {
    checkCount = 2;
  } else if (config.frequencyMode === 'random_1_2') {
    checkCount = Math.random() < 0.5 ? 1 : 2;
  }

  if (checkCount === 1) {
    return {
      slots: [formatMinutesToHHMM(randomInt(startMin, endMin))],
      modeUsed: '1x',
    };
  }

  const desiredGap = Math.max(30, Math.min(config.minGapMinutes, Math.floor(span * 0.6)));
  const mid = startMin + Math.floor(span / 2);
  const halfGap = Math.floor(desiredGap / 2);

  const morningEnd = Math.max(startMin + 15, mid - halfGap);
  const afternoonStart = Math.min(endMin - 15, mid + halfGap);

  const slot1 = randomInt(startMin, morningEnd);
  const slot2 = randomInt(afternoonStart, endMin);

  const sorted = [slot1, slot2].sort((a, b) => a - b);
  return {
    slots: sorted.map(formatMinutesToHHMM),
    modeUsed: '2x',
  };
}

export function generateUpcomingPlan(config: ScheduleConfig, daysCount = 7, startFrom = new Date()): PlannedDaySchedule[] {
  const plan: PlannedDaySchedule[] = [];
  const activeSet = new Set(config.activeDays);

  for (let i = 0; i < daysCount; i += 1) {
    const dayDate = new Date(startFrom.getTime() + i * 24 * 60 * 60 * 1000);
    const { dayOfWeek, dayLabel, displayDate } = getDayParts(dayDate, config.timezone);
    const isActiveDay = config.enabled && activeSet.has(dayOfWeek);

    if (!isActiveDay) {
      plan.push({
        dateKey: toDateKey(dayDate, config.timezone),
        dayLabel,
        displayDate,
        isActiveDay: false,
        slots: [],
        modeUsed: 'off',
      });
      continue;
    }

    const { slots, modeUsed } = generateDailySlots(config);
    plan.push({
      dateKey: toDateKey(dayDate, config.timezone),
      dayLabel,
      displayDate,
      isActiveDay: true,
      slots,
      modeUsed,
    });
  }

  return plan;
}

export function findNextScheduledSlot(
  plan: PlannedDaySchedule[],
  timezone: TimezoneId,
  now = new Date()
): { dayLabel: string; displayDate: string; time: string; isToday: boolean } | null {
  const todayKey = toDateKey(now, timezone);
  const currentHHMM = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);

  for (const day of plan) {
    if (!day.isActiveDay || day.slots.length === 0) continue;
    for (const slot of day.slots) {
      if (day.dateKey < todayKey) continue;
      if (day.dateKey === todayKey && slot <= currentHHMM) continue;
      return {
        dayLabel: day.dayLabel,
        displayDate: day.displayDate,
        time: slot,
        isToday: day.dateKey === todayKey,
      };
    }
  }
  return null;
}

export function summarizeActiveDays(activeDays: number[]): string {
  const ordered = [1, 2, 3, 4, 5, 6, 0].filter((d) => activeDays.includes(d));
  if (ordered.length === 0) return 'Tidak ada hari aktif';
  if (
    ordered.length === 5 &&
    ordered.every((d, idx) => d === [1, 2, 3, 4, 5][idx])
  ) {
    return 'Senin–Jumat';
  }
  if (ordered.length === 7) return 'Setiap hari';
  return ordered
    .map((d) => DAY_OPTIONS.find((opt) => opt.value === d)?.short ?? '')
    .filter(Boolean)
    .join(', ');
}
