import { Calendar, Download, RefreshCw, ArrowRight, Plus } from 'lucide-react';
import type {
  NavTab,
  NotificationConfig,
  NotificationLog,
  PlannedDaySchedule,
  ScheduleConfig,
  WebinarItem,
} from '../types/app';
import {
  findNextScheduledSlot,
  getTimezoneShort,
  pad2,
  summarizeActiveDays,
} from '../utils/scheduler';
import { formatDisplayDate, isUpcomingWebinar, maskPhoneNumber } from '../utils/formatter';

interface OverviewViewProps {
  webinars: WebinarItem[];
  schedule: ScheduleConfig;
  notifications: NotificationConfig;
  logs: NotificationLog[];
  plan: PlannedDaySchedule[];
  onRegeneratePlan: () => void;
  onNavigate: (tab: NavTab) => void;
  onQuickAddWebinar: () => void;
  onDownloadExtension: () => void;
  isGeneratingZip: boolean;
}

export function OverviewView({
  webinars,
  schedule,
  notifications,
  logs,
  plan,
  onRegeneratePlan,
  onNavigate,
  onQuickAddWebinar,
  onDownloadExtension,
  isGeneratingZip,
}: OverviewViewProps) {
  const tzShort = getTimezoneShort(schedule.timezone);
  const nextSlot = findNextScheduledSlot(plan, schedule.timezone);
  const upcomingCount = webinars.filter(isUpcomingWebinar).length;
  const unnotifiedCount = webinars.filter((w) => !w.notifiedAt).length;
  const waReady = Boolean(
    notifications.waEnabled &&
      notifications.waPhone &&
      (notifications.waProvider === 'local_bot'
        ? notifications.localBotUrl && notifications.localBotToken
        : notifications.waApiKey)
  );
  const ntfyReady = Boolean(notifications.ntfyEnabled && notifications.ntfyTopic);
  const latestWebinars = webinars.slice(0, 4);
  const lastLog = logs[0];

  const freqLabel =
    schedule.frequencyMode === 'random_1_2'
      ? 'Acak 1× atau 2× / hari'
      : schedule.frequencyMode === 'always_1'
      ? '1× / hari'
      : '2× / hari';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink text-balance">
            Ringkasan Pemantauan
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Pantau jadwal webinar SemestaBangkom langsung dari Chrome laptop tanpa server maupun IP publik.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onDownloadExtension}
            disabled={isGeneratingZip}
            className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {isGeneratingZip ? 'Menyiapkan ZIP...' : 'Unduh Ekstensi'}
          </button>
        </div>
      </div>

      {/* Single-level KPI row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Jadwal Cek Berikutnya</p>
          <p className="mt-2 font-mono text-lg font-semibold text-ink tabular-nums">
            {schedule.enabled && nextSlot ? `${nextSlot.time} ${tzShort}` : 'Dijeda'}
          </p>
          <p className="mt-1 text-xs text-ink-secondary tabular-nums">
            {schedule.enabled && nextSlot
              ? `${nextSlot.isToday ? 'Hari ini' : nextSlot.dayLabel}, ${nextSlot.displayDate}`
              : 'Aktifkan di menu Jadwal Acak'}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Arsip Webinar</p>
          <p className="mt-2 font-mono text-lg font-semibold text-ink tabular-nums">
            {webinars.length} item
          </p>
          <p className="mt-1 text-xs text-ink-secondary tabular-nums">
            {upcomingCount} mendatang · {unnotifiedCount} belum dinotif
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-5">
          <p className="text-xs font-medium text-ink-muted">WhatsApp Pribadi</p>
          <p className={`mt-2 text-lg font-semibold ${waReady ? 'text-emerald-700' : 'text-amber-700'}`}>
            {waReady ? 'Siap dipakai' : 'Perlu diatur'}
          </p>
          <p className="mt-1 text-xs text-ink-secondary tabular-nums">
            {waReady
              ? maskPhoneNumber(notifications.waPhone)
              : ntfyReady
              ? 'Cadangan ntfy aktif'
              : notifications.waProvider === 'local_bot'
              ? 'Atur nomor & Bot WA Lokal'
              : 'Isi nomor & API key CallMeBot'}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Pola Pengecekan</p>
          <p className="mt-2 text-lg font-semibold text-ink">{freqLabel}</p>
          <p className="mt-1 text-xs text-ink-secondary tabular-nums">
            {summarizeActiveDays(schedule.activeDays)} · {pad2(schedule.startHour)}:{pad2(schedule.startMinute)}–
            {pad2(schedule.endHour)}:{pad2(schedule.endMinute)} {tzShort}
          </p>
        </div>
      </div>

      {/* Main 2-column content */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Randomized 7-day preview table */}
        <section className="rounded-xl border border-line bg-surface lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-ink">Simulasi Jadwal Acak 7 Hari</h2>
              <p className="text-xs text-ink-secondary">
                Sabtu dan Minggu dilewati otomatis; pengecekan 2× diberi jeda pagi dan siang.
              </p>
            </div>
            <button
              type="button"
              onClick={onRegeneratePlan}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-muted whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Acak ulang
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-medium text-ink-muted">
                  <th className="px-5 py-3">Hari & Tanggal</th>
                  <th className="px-5 py-3">Frekuensi</th>
                  <th className="px-5 py-3 text-right">Jam Acak ({tzShort})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {plan.slice(0, 7).map((day) => (
                  <tr
                    key={day.dateKey}
                    className={`transition-colors ${day.isActiveDay ? 'hover:bg-canvas' : 'bg-canvas/60 text-ink-muted'}`}
                  >
                    <td className="px-5 py-3 font-medium whitespace-nowrap">
                      {day.dayLabel}
                      <span className="ml-2 text-xs font-normal text-ink-muted tabular-nums">
                        {day.displayDate}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs whitespace-nowrap">
                      {day.isActiveDay ? `${day.modeUsed} cek` : 'Libur'}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      {day.isActiveDay ? day.slots.join('  ·  ') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-ink-secondary">
            <span>
              Pengingat sesi habis: {schedule.sessionExpiredAlert ? 'Aktif (maks. 1× per hari)' : 'Nonaktif'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('schedule')}
              className="inline-flex items-center gap-1 font-medium text-accent hover:text-accent-hover cursor-pointer whitespace-nowrap"
            >
              Atur jadwal
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>

        {/* Right column: Recent webinars + quick setup steps */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-xl border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="text-base font-semibold text-ink">Webinar Terbaru</h2>
              <button
                type="button"
                onClick={() => onNavigate('webinars')}
                className="text-xs font-medium text-accent hover:text-accent-hover cursor-pointer whitespace-nowrap"
              >
                Lihat semua
              </button>
            </div>

            {latestWebinars.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <Calendar className="mx-auto h-7 w-7 text-ink-muted" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-ink">Belum ada webinar tersimpan</p>
                <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
                  Pasang Ekstensi Chrome untuk menangkap jadwal otomatis setelah login, atau catat manual untuk menguji template pesan WhatsApp.
                </p>
                <button
                  type="button"
                  onClick={onQuickAddWebinar}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Catat webinar pertama
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {latestWebinars.map((item) => (
                  <li key={item.id} className="px-5 py-3.5">
                    <p className="text-sm font-semibold text-ink line-clamp-1">{item.title}</p>
                    <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                      {formatDisplayDate(item.date)}
                      {item.time ? ` · ${item.time}` : ''}
                      {' · '}
                      <span className={item.notifiedAt ? 'text-emerald-700' : 'text-amber-700'}>
                        {item.notifiedAt ? 'Sudah dinotif' : 'Belum dinotif'}
                      </span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-base font-semibold text-ink">Langkah Cepat Mulai Pakai</h2>
            <ol className="mt-3 space-y-3 text-sm">
              <li className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-ink">
                    {notifications.waProvider === 'local_bot'
                      ? '1. Siapkan Bot WA Lokal (nomor kedua)'
                      : '1. Hubungkan 1 nomor WA (CallMeBot)'}
                  </p>
                  <p className="text-xs text-ink-secondary">
                    {waReady
                      ? `Terpasang untuk ${maskPhoneNumber(notifications.waPhone)}.`
                      : notifications.waProvider === 'local_bot'
                      ? 'Gratis & stabil, scan QR sekali di laptop.'
                      : 'Gratis, butuh aktivasi 1 kali lewat WA.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('notifications')}
                  className="text-xs font-medium text-accent hover:text-accent-hover cursor-pointer whitespace-nowrap shrink-0"
                >
                  {waReady ? 'Ubah' : 'Atur'}
                </button>
              </li>
              <li className="flex items-start justify-between gap-3 border-t border-line pt-3">
                <div>
                  <p className="font-medium text-ink">2. Unduh & pasang ekstensi di Chrome</p>
                  <p className="text-xs text-ink-secondary">
                    Berjalan mandiri di laptop, token dinamis otomatis diikuti.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('extension')}
                  className="text-xs font-medium text-accent hover:text-accent-hover cursor-pointer whitespace-nowrap shrink-0"
                >
                  Panduan
                </button>
              </li>
              <li className="flex items-start justify-between gap-3 border-t border-line pt-3">
                <div>
                  <p className="font-medium text-ink">3. Tes pengiriman terakhir</p>
                  <p className="text-xs text-ink-secondary tabular-nums">
                    {lastLog
                      ? `${lastLog.channel.toUpperCase()} · ${lastLog.status === 'success' ? 'Berhasil' : 'Gagal'} — ${lastLog.subject}`
                      : 'Belum ada riwayat tes pengiriman.'}
                  </p>
                </div>
              </li>
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
