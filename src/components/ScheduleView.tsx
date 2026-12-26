import { RefreshCw } from 'lucide-react';
import type { FrequencyMode, PlannedDaySchedule, ScheduleConfig, TimezoneId } from '../types/app';
import { DAY_OPTIONS, TIMEZONE_OPTIONS, getTimezoneShort, pad2 } from '../utils/scheduler';

interface ScheduleViewProps {
  schedule: ScheduleConfig;
  plan: PlannedDaySchedule[];
  onChangeSchedule: (next: ScheduleConfig) => void;
  onRegeneratePlan: () => void;
}

export function ScheduleView({
  schedule,
  plan,
  onChangeSchedule,
  onRegeneratePlan,
}: ScheduleViewProps) {
  const tzShort = getTimezoneShort(schedule.timezone);

  function toggleDay(dayVal: number) {
    const exists = schedule.activeDays.includes(dayVal);
    const nextDays = exists
      ? schedule.activeDays.filter((d) => d !== dayVal)
      : [...schedule.activeDays, dayVal];
    onChangeSchedule({ ...schedule, activeDays: nextDays });
  }

  function updateField<K extends keyof ScheduleConfig>(key: K, value: ScheduleConfig[K]) {
    onChangeSchedule({ ...schedule, [key]: value });
  }

  const freqOptions: Array<{ id: FrequencyMode; title: string; desc: string }> = [
    {
      id: 'random_1_2',
      title: 'Acak 1× atau 2× per hari',
      desc: 'Paling natural — kadang hanya sekali, kadang dua kali dengan jeda pagi & siang.',
    },
    {
      id: 'always_1',
      title: 'Selalu 1× per hari',
      desc: 'Sangat ringan, satu kali pengecekan acak di sepanjang jam kerja.',
    },
    {
      id: 'always_2',
      title: 'Selalu 2× per hari',
      desc: 'Satu kali sesi pagi dan satu kali sesi siang/sore untuk respon lebih cepat.',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Jadwal Acak Jam Kerja</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Atur pola pengecekan agar tetap wajar seperti kunjungan manusia dan tidak mengecek di hari libur.
          </p>
        </div>
        <button
          type="button"
          onClick={onRegeneratePlan}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-hover cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Acak Ulang Simulasi
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <section className="rounded-xl border border-line bg-surface p-6 space-y-6 lg:col-span-6">
          <div className="flex items-center justify-between gap-4 border-b border-line pb-4">
            <div>
              <h2 className="text-base font-semibold text-ink">Pemantauan Otomatis</h2>
              <p className="text-xs text-ink-secondary">
                Digunakan saat Anda mengunduh ulang paket Ekstensi Chrome.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-sm font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={schedule.enabled}
                onChange={(e) => updateField('enabled', e.target.checked)}
                className="h-4 w-4 accent-[#0F766E]"
              />
              Aktif
            </label>
          </div>

          {/* Active Days */}
          <div>
            <p className="text-sm font-semibold text-ink">Hari Kerja Aktif</p>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Sabtu dan Minggu dimatikan secara default karena hari libur.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {DAY_OPTIONS.map((day) => {
                const active = schedule.activeDays.includes(day.value);
                return (
                  <button
                    key={day.value}
                    type="button"
                    onClick={() => toggleDay(day.value)}
                    aria-pressed={active}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'border-accent bg-accent text-white'
                        : 'border-line-strong bg-surface text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {day.short}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Work Hours */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="block text-sm">
              <span className="font-semibold text-ink">Jam Mulai</span>
              <div className="mt-1 flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={22}
                  value={schedule.startHour}
                  onChange={(e) => updateField('startHour', Math.max(0, Math.min(22, Number(e.target.value))))}
                  className="w-full rounded-lg border border-line-strong px-2.5 py-2 font-mono text-sm tabular-nums"
                />
                <span className="text-ink-muted">:</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={schedule.startMinute}
                  onChange={(e) => updateField('startMinute', Math.max(0, Math.min(59, Number(e.target.value))))}
                  className="w-full rounded-lg border border-line-strong px-2.5 py-2 font-mono text-sm tabular-nums"
                />
              </div>
            </label>

            <label className="block text-sm">
              <span className="font-semibold text-ink">Jam Selesai</span>
              <div className="mt-1 flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={23}
                  value={schedule.endHour}
                  onChange={(e) =>
                    updateField('endHour', Math.max(schedule.startHour + 1, Math.min(23, Number(e.target.value))))
                  }
                  className="w-full rounded-lg border border-line-strong px-2.5 py-2 font-mono text-sm tabular-nums"
                />
                <span className="text-ink-muted">:</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={schedule.endMinute}
                  onChange={(e) => updateField('endMinute', Math.max(0, Math.min(59, Number(e.target.value))))}
                  className="w-full rounded-lg border border-line-strong px-2.5 py-2 font-mono text-sm tabular-nums"
                />
              </div>
            </label>

            <label className="block text-sm">
              <span className="font-semibold text-ink">Zona Waktu</span>
              <select
                value={schedule.timezone}
                onChange={(e) => updateField('timezone', e.target.value as TimezoneId)}
                className="mt-1 w-full rounded-lg border border-line-strong bg-surface px-2.5 py-2 text-sm"
              >
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Frequency Mode */}
          <div>
            <p className="text-sm font-semibold text-ink">Frekuensi Cek per Hari</p>
            <div className="mt-2.5 space-y-2">
              {freqOptions.map((opt) => {
                const selected = schedule.frequencyMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateField('frequencyMode', opt.id)}
                    className={`w-full rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-accent bg-accent-soft/60'
                        : 'border-line bg-surface hover:bg-canvas'
                    }`}
                  >
                    <p className="text-sm font-semibold text-ink">{opt.title}</p>
                    <p className="mt-0.5 text-xs text-ink-secondary">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Spacing and startup delay */}
          <div className="grid grid-cols-1 gap-4 border-t border-line pt-5 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-medium text-ink">Jeda minimum saat 2× (menit)</span>
              <input
                type="number"
                min={30}
                max={360}
                value={schedule.minGapMinutes}
                onChange={(e) => updateField('minGapMinutes', Math.max(30, Math.min(360, Number(e.target.value))))}
                className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 font-mono text-sm tabular-nums"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-ink">Tunda acak saat Chrome baru dibuka</span>
              <div className="mt-1 flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={schedule.bootDelayMin}
                  onChange={(e) => updateField('bootDelayMin', Math.max(1, Math.min(30, Number(e.target.value))))}
                  className="w-full rounded-lg border border-line-strong px-2.5 py-2 font-mono text-sm tabular-nums"
                />
                <span className="text-xs text-ink-muted shrink-0">s/d</span>
                <input
                  type="number"
                  min={2}
                  max={60}
                  value={schedule.bootDelayMax}
                  onChange={(e) =>
                    updateField('bootDelayMax', Math.max(schedule.bootDelayMin + 1, Math.min(60, Number(e.target.value))))
                  }
                  className="w-full rounded-lg border border-line-strong px-2.5 py-2 font-mono text-sm tabular-nums"
                />
                <span className="text-xs text-ink-muted shrink-0">mnt</span>
              </div>
            </label>
          </div>

          <label className="flex items-start gap-2.5 border-t border-line pt-4 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={schedule.sessionExpiredAlert}
              onChange={(e) => updateField('sessionExpiredAlert', e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#0F766E]"
            />
            <span>
              <span className="font-medium text-ink">Kirim pengingat jika sesi login habis</span>
              <span className="block text-xs text-ink-secondary">
                Jika suatu hari Anda keluar otomatis dari SemestaBangkom, kirim maksimal 1 notif pengingat per hari.
              </span>
            </span>
          </label>
        </section>

        {/* 10-day timeline preview */}
        <section className="rounded-xl border border-line bg-surface lg:col-span-6">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-base font-semibold text-ink">Pratinjau 10 Hari ke Depan</h2>
            <p className="text-xs text-ink-secondary tabular-nums">
              Rentang kerja {pad2(schedule.startHour)}:{pad2(schedule.startMinute)}–{pad2(schedule.endHour)}:
              {pad2(schedule.endMinute)} {tzShort}. Titik waktu nyata akan diacak ulang otomatis setiap hari.
            </p>
          </div>
          <div className="divide-y divide-line">
            {plan.map((day) => {
              const startTotal = schedule.startHour * 60 + schedule.startMinute;
              const endTotal = schedule.endHour * 60 + schedule.endMinute;
              const span = Math.max(1, endTotal - startTotal);
              return (
                <div
                  key={day.dateKey}
                  className={`px-5 py-3.5 ${day.isActiveDay ? '' : 'bg-canvas/60 text-ink-muted'}`}
                >
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <div className="font-medium">
                      {day.dayLabel}
                      <span className="ml-2 text-xs font-normal text-ink-muted tabular-nums">
                        {day.displayDate}
                      </span>
                    </div>
                    <div className="font-mono text-xs tabular-nums">
                      {day.isActiveDay ? day.slots.join('  ·  ') : 'Libur — dilewati'}
                    </div>
                  </div>
                  {day.isActiveDay && (
                    <div className="relative mt-2.5 h-2 rounded-full bg-surface-muted">
                      {day.slots.map((slot) => {
                        const [h, m] = slot.split(':').map(Number);
                        const pct = Math.max(2, Math.min(98, (((h * 60 + m) - startTotal) / span) * 100));
                        return (
                          <span
                            key={slot}
                            style={{ left: `${pct}%` }}
                            title={`${slot} ${tzShort}`}
                            className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-2 ring-surface"
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
