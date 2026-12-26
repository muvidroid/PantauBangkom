import { useEffect, useState } from 'react';
import {
  Bell,
  CalendarDays,
  Clock,
  Download,
  LayoutDashboard,
  Menu,
  Puzzle,
  X,
} from 'lucide-react';
import { OverviewView } from './components/OverviewView';
import { WebinarsView } from './components/WebinarsView';
import { ScheduleView } from './components/ScheduleView';
import { NotificationsView } from './components/NotificationsView';
import { ExtensionView } from './components/ExtensionView';
import type {
  NavTab,
  NotificationConfig,
  NotificationLog,
  ParserConfig,
  PlannedDaySchedule,
  ScheduleConfig,
  WebinarItem,
} from './types/app';
import { generateUpcomingPlan } from './utils/scheduler';
import { maskPhoneNumber, renderMessageTemplate } from './utils/formatter';
import { downloadBlob, generateExtensionZipBlob } from './utils/extensionBuilder';
import {
  loadNotificationConfig,
  loadNotificationLogs,
  loadParserConfig,
  loadScheduleConfig,
  loadWebinars,
  saveNotificationConfig,
  saveNotificationLogs,
  saveParserConfig,
  saveScheduleConfig,
  saveWebinars,
} from './utils/storage';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'webinars', label: 'Arsip Webinar', icon: CalendarDays },
  { id: 'schedule', label: 'Jadwal Acak', icon: Clock },
  { id: 'notifications', label: 'Notifikasi WA', icon: Bell },
  { id: 'extension', label: 'Ekstensi Chrome', icon: Puzzle },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isGeneratingZip, setIsGeneratingZip] = useState(false);
  const [includeCredentialsInZip, setIncludeCredentialsInZip] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  const [webinars, setWebinars] = useState<WebinarItem[]>(() => loadWebinars());
  const [schedule, setSchedule] = useState<ScheduleConfig>(() => loadScheduleConfig());
  const [notifications, setNotifications] = useState<NotificationConfig>(() => loadNotificationConfig());
  const [parser, setParser] = useState<ParserConfig>(() => loadParserConfig());
  const [logs, setLogs] = useState<NotificationLog[]>(() => loadNotificationLogs());
  const [plan, setPlan] = useState<PlannedDaySchedule[]>(() => generateUpcomingPlan(loadScheduleConfig(), 10));

  useEffect(() => saveWebinars(webinars), [webinars]);
  useEffect(() => saveScheduleConfig(schedule), [schedule]);
  useEffect(() => saveNotificationConfig(notifications), [notifications]);
  useEffect(() => saveParserConfig(parser), [parser]);
  useEffect(() => saveNotificationLogs(logs), [logs]);

  function showToast(text: string, tone: 'success' | 'error' = 'success') {
    setToast({ text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }

  function addLog(entry: Omit<NotificationLog, 'id' | 'timestamp'>) {
    const newEntry: NotificationLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    setLogs((prev) => [newEntry, ...prev].slice(0, 100));
  }

  function handleChangeSchedule(next: ScheduleConfig) {
    setSchedule(next);
    setPlan(generateUpcomingPlan(next, 10));
  }

  function handleRegeneratePlan() {
    setPlan(generateUpcomingPlan(schedule, 10));
    showToast('Simulasi jadwal acak diperbarui.');
  }

  function handleAddWebinar(item: WebinarItem) {
    setWebinars((prev) => {
      const exists = prev.some((w) => w.id === item.id);
      if (exists) return prev.map((w) => (w.id === item.id ? item : w));
      return [item, ...prev];
    });
    showToast('Webinar berhasil disimpan ke arsip.');
  }

  function handleDeleteWebinar(id: string) {
    setWebinars((prev) => prev.filter((w) => w.id !== id));
    showToast('Webinar dihapus dari arsip.');
  }

  function handleToggleNotified(id: string) {
    setWebinars((prev) =>
      prev.map((w) =>
        w.id === id ? { ...w, notifiedAt: w.notifiedAt ? undefined : new Date().toISOString() } : w
      )
    );
  }

  function handleImportWebinars(imported: WebinarItem[]) {
    let addedCount = 0;
    setWebinars((prev) => {
      const map = new Map(prev.map((w) => [w.id, w]));
      for (const item of imported) {
        if (!map.has(item.id)) addedCount += 1;
        map.set(item.id, item);
      }
      return Array.from(map.values()).sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));
    });
    showToast(`Berhasil mengimpor data (${addedCount} webinar baru).`);
  }

  async function callLocalBotDirect(message: string, subject: string): Promise<boolean> {
    const phoneDigits = notifications.waPhone.replace(/\D/g, '');
    const normPhone = phoneDigits.startsWith('0') ? `62${phoneDigits.slice(1)}` : phoneDigits;
    if (!normPhone) {
      showToast('Isi nomor WhatsApp penerima utama terlebih dahulu.', 'error');
      return false;
    }
    const baseUrl = notifications.localBotUrl.trim().replace(/\/+$/, '');
    if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(baseUrl)) {
      showToast('Alamat Bot Lokal harus http://127.0.0.1:<port> atau http://localhost:<port>.', 'error');
      return false;
    }
    if (!notifications.localBotToken.trim()) {
      showToast('Token Bot Lokal belum diisi.', 'error');
      return false;
    }
    try {
      const res = await fetch(`${baseUrl}/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${notifications.localBotToken.trim()}`,
        },
        body: JSON.stringify({ phone: normPhone, message: message.slice(0, 1500) }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; detail?: string; error?: string };
      const ok = Boolean(res.ok && data.ok);
      addLog({
        channel: 'local_bot',
        recipientMasked: maskPhoneNumber(normPhone),
        subject,
        status: ok ? 'success' : 'failed',
        detail: ok ? data.detail || 'Terkirim via Bot WA Lokal.' : data.error || 'Gagal mengirim lewat Bot WA Lokal.',
      });
      if (ok) {
        showToast('Pesan WhatsApp berhasil dikirim lewat Bot WA Lokal.');
        return true;
      }
      showToast(data.error || 'Bot WA Lokal gagal mengirim.', 'error');
      return false;
    } catch {
      addLog({
        channel: 'local_bot',
        recipientMasked: maskPhoneNumber(normPhone),
        subject,
        status: 'failed',
        detail: 'Tidak dapat terhubung ke Bot WA Lokal di laptop ini (pastikan MULAI_BOT.bat sedang berjalan).',
      });
      showToast('Bot WA Lokal belum berjalan di laptop ini. Buka MULAI_BOT.bat lalu coba lagi.', 'error');
      return false;
    }
  }

  async function callWhatsAppProxy(message: string, subject: string): Promise<boolean> {
    if (notifications.waProvider === 'local_bot') {
      return callLocalBotDirect(message, subject);
    }
    if (!notifications.waPhone || !notifications.waApiKey) {
      showToast('Isi nomor WhatsApp dan API Key CallMeBot terlebih dahulu di menu Notifikasi WA.', 'error');
      return false;
    }
    try {
      const res = await fetch('/api/notify/whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: notifications.waPhone,
          apiKey: notifications.waApiKey,
          message,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; detail?: string; error?: string };
      addLog({
        channel: 'whatsapp',
        recipientMasked: maskPhoneNumber(notifications.waPhone),
        subject,
        status: data.ok ? 'success' : 'failed',
        detail: data.ok ? data.detail || 'Terkirim' : data.error || 'Gagal mengirim',
      });
      if (data.ok) {
        showToast('Notifikasi WhatsApp berhasil diteruskan ke CallMeBot.');
        return true;
      }
      showToast(data.error || 'Gagal mengirim WhatsApp.', 'error');
      return false;
    } catch {
      addLog({
        channel: 'whatsapp',
        recipientMasked: maskPhoneNumber(notifications.waPhone),
        subject,
        status: 'failed',
        detail: 'Gagal terhubung ke server lokal.',
      });
      showToast('Gagal menghubungi server lokal untuk mengirim WhatsApp.', 'error');
      return false;
    }
  }

  async function callNtfyProxy(title: string, message: string, clickUrl?: string): Promise<boolean> {
    if (!notifications.ntfyTopic) {
      showToast('Nama topik ntfy belum diisi.', 'error');
      return false;
    }
    try {
      const res = await fetch('/api/notify/ntfy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: notifications.ntfyTopic,
          title,
          message,
          clickUrl,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; detail?: string; error?: string };
      addLog({
        channel: 'ntfy',
        recipientMasked: `ntfy.sh/${notifications.ntfyTopic.slice(0, 10)}…`,
        subject: title,
        status: data.ok ? 'success' : 'failed',
        detail: data.ok ? data.detail || 'Terkirim' : data.error || 'Gagal mengirim',
      });
      if (data.ok) {
        showToast('Push notifikasi ntfy berhasil terkirim.');
        return true;
      }
      showToast(data.error || 'Gagal mengirim ntfy.', 'error');
      return false;
    } catch {
      addLog({
        channel: 'ntfy',
        recipientMasked: `ntfy.sh/${notifications.ntfyTopic.slice(0, 10)}…`,
        subject: title,
        status: 'failed',
        detail: 'Gagal terhubung ke server lokal.',
      });
      showToast('Gagal menghubungi server lokal untuk mengirim ntfy.', 'error');
      return false;
    }
  }

  async function handleSendWebinarNotification(item: WebinarItem) {
    const message = renderMessageTemplate(notifications.messageTemplate, item);
    const waReady =
      notifications.waEnabled &&
      Boolean(notifications.waPhone) &&
      (notifications.waProvider === 'local_bot'
        ? Boolean(notifications.localBotUrl && notifications.localBotToken)
        : Boolean(notifications.waApiKey));
    let sent = false;
    if (waReady) {
      sent = (await callWhatsAppProxy(message, item.title)) || sent;
    }
    if (notifications.ntfyEnabled && notifications.ntfyTopic) {
      sent = (await callNtfyProxy(`Webinar Baru: ${item.title}`, message, item.link)) || sent;
    }
    if (!waReady && !notifications.ntfyEnabled) {
      showToast('Lengkapi pengaturan WhatsApp (Bot WA Lokal / CallMeBot) atau aktifkan ntfy terlebih dahulu.', 'error');
      return;
    }
    if (sent) {
      setWebinars((prev) =>
        prev.map((w) => (w.id === item.id ? { ...w, notifiedAt: new Date().toISOString() } : w))
      );
    }
  }

  async function handleTestSessionExpired() {
    const msg =
      'Pengingat PantauBangkom: Sesi login SemestaBangkom habis. Buka https://semestabangkom.id di Chrome laptop dan klik login sekali lagi agar pemantauan berlanjut.';
    const waReady =
      notifications.waEnabled &&
      Boolean(notifications.waPhone) &&
      (notifications.waProvider === 'local_bot'
        ? Boolean(notifications.localBotUrl && notifications.localBotToken)
        : Boolean(notifications.waApiKey));
    if (waReady) {
      await callWhatsAppProxy(msg, 'Tes Pengingat Sesi Habis');
    } else if (notifications.ntfyEnabled && notifications.ntfyTopic) {
      await callNtfyProxy('Sesi SemestaBangkom Habis', msg, 'https://semestabangkom.id');
    } else {
      showToast('Lengkapi pengaturan Bot WA Lokal / CallMeBot (atau aktifkan ntfy) untuk mengetes pengingat ini.', 'error');
    }
  }

  async function handleDownloadExtension() {
    setIsGeneratingZip(true);
    try {
      const blob = await generateExtensionZipBlob({
        schedule,
        notifications,
        parser,
        includeCredentials: includeCredentialsInZip,
      });
      downloadBlob(blob, 'pantaubangkom-extension.zip');
      showToast('Paket Ekstensi Chrome (ZIP) berhasil diunduh.');
    } catch {
      showToast('Gagal membuat file ZIP ekstensi.', 'error');
    } finally {
      setIsGeneratingZip(false);
    }
  }

  const activeLabel = NAV_ITEMS.find((i) => i.id === activeTab)?.label ?? 'Ringkasan';

  return (
    <div className="min-h-screen bg-canvas text-ink flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-[248px] lg:flex-col lg:fixed lg:inset-y-0 border-r border-line bg-surface">
        <div className="flex h-16 items-center px-6 border-b border-line">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer"
          >
            PantauBangkom
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1" aria-label="Menu utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-accent-soft text-accent font-semibold'
                    : 'text-ink-secondary hover:bg-canvas hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-line p-4 text-xs text-ink-muted leading-relaxed">
          <p className="font-medium text-ink">Target</p>
          <p className="font-mono mt-0.5 truncate">semestabangkom.id</p>
          <p className="mt-2">Berjalan lokal di browser · tanpa server publik.</p>
        </div>
      </aside>

      {/* Mobile sidebar drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 flex w-64 flex-col bg-surface border-r border-line">
            <div className="flex h-16 items-center justify-between px-5 border-b border-line">
              <span className="text-lg font-bold tracking-tight text-ink">PantauBangkom</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
                className="rounded-md p-1.5 text-ink-secondary hover:text-ink cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium cursor-pointer ${
                      active
                        ? 'bg-accent-soft text-accent font-semibold'
                        : 'text-ink-secondary hover:bg-canvas hover:text-ink'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main viewport */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-line bg-surface/95 px-4 sm:px-6 lg:px-8 backdrop-blur-xs">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu"
              className="rounded-lg border border-line p-2 text-ink-secondary hover:text-ink lg:hidden cursor-pointer shrink-0"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-ink-muted hidden sm:inline whitespace-nowrap">PantauBangkom</span>
              <span className="text-ink-muted hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-ink truncate">{activeLabel}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadExtension}
            disabled={isGeneratingZip}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{isGeneratingZip ? 'Menyiapkan...' : 'Unduh Ekstensi ZIP'}</span>
            <span className="sm:hidden">ZIP</span>
          </button>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-[1200px] w-full mx-auto">
          {toast && (
            <div
              role="status"
              className={`mb-5 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm font-medium ${
                toast.tone === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Tutup pemberitahuan"
                className="text-current/70 hover:text-current cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewView
              webinars={webinars}
              schedule={schedule}
              notifications={notifications}
              logs={logs}
              plan={plan}
              onRegeneratePlan={handleRegeneratePlan}
              onNavigate={setActiveTab}
              onQuickAddWebinar={() => {
                setActiveTab('webinars');
                setIsAddModalOpen(true);
              }}
              onDownloadExtension={handleDownloadExtension}
              isGeneratingZip={isGeneratingZip}
            />
          )}

          {activeTab === 'webinars' && (
            <WebinarsView
              webinars={webinars}
              onAddWebinar={handleAddWebinar}
              onDeleteWebinar={handleDeleteWebinar}
              onToggleNotified={handleToggleNotified}
              onSendNotification={handleSendWebinarNotification}
              onImportWebinars={handleImportWebinars}
              isAddModalOpen={isAddModalOpen}
              onSetAddModalOpen={setIsAddModalOpen}
            />
          )}

          {activeTab === 'schedule' && (
            <ScheduleView
              schedule={schedule}
              plan={plan}
              onChangeSchedule={handleChangeSchedule}
              onRegeneratePlan={handleRegeneratePlan}
            />
          )}

          {activeTab === 'notifications' && (
            <NotificationsView
              config={notifications}
              logs={logs}
              onChangeConfig={setNotifications}
              onTestWhatsApp={() =>
                callWhatsAppProxy(
                  notifications.waProvider === 'local_bot'
                    ? 'Tes PantauBangkom: Pengiriman dari Bot WA Lokal (nomor kedua) berhasil aktif!'
                    : 'Tes PantauBangkom: Koneksi WhatsApp CallMeBot berhasil aktif!',
                  'Tes Koneksi WA'
                ).then(() => undefined)
              }
              onTestNtfy={() =>
                callNtfyProxy(
                  'Tes PantauBangkom',
                  'Tes PantauBangkom: Notifikasi push ntfy.sh berhasil aktif!',
                  'https://semestabangkom.id'
                ).then(() => undefined)
              }
              onTestSessionExpired={handleTestSessionExpired}
              onClearLogs={() => {
                setLogs([]);
                showToast('Riwayat pengiriman dibersihkan.');
              }}
              onNotifyToast={showToast}
            />
          )}

          {activeTab === 'extension' && (
            <ExtensionView
              schedule={schedule}
              notifications={notifications}
              parser={parser}
              includeCredentialsInZip={includeCredentialsInZip}
              onChangeIncludeCredentials={setIncludeCredentialsInZip}
              onChangeParser={setParser}
              onDownloadExtension={handleDownloadExtension}
              isGeneratingZip={isGeneratingZip}
            />
          )}
        </main>
      </div>
    </div>
  );
}
