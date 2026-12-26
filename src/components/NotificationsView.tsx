import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  RefreshCw,
  Send,
  ShieldAlert,
  Wifi,
} from 'lucide-react';
import type { NotificationConfig, NotificationLog, WaProvider } from '../types/app';
import {
  formatShortDateTime,
  generateRandomNtfyTopic,
  renderMessageTemplate,
} from '../utils/formatter';
import { generateLocalBotToken } from '../utils/storage';
import { generateLocalBotZipBlob } from '../utils/localBotBuilder';
import { downloadBlob } from '../utils/extensionBuilder';

interface NotificationsViewProps {
  config: NotificationConfig;
  logs: NotificationLog[];
  onChangeConfig: (next: NotificationConfig) => void;
  onTestWhatsApp: () => Promise<void>;
  onTestNtfy: () => Promise<void>;
  onTestSessionExpired: () => Promise<void>;
  onClearLogs: () => void;
  onNotifyToast: (text: string, tone?: 'success' | 'error') => void;
}

export function NotificationsView({
  config,
  logs,
  onChangeConfig,
  onTestWhatsApp,
  onTestNtfy,
  onTestSessionExpired,
  onClearLogs,
  onNotifyToast,
}: NotificationsViewProps) {
  const [testingWa, setTestingWa] = useState(false);
  const [testingNtfy, setTestingNtfy] = useState(false);
  const [testingSession, setTestingSession] = useState(false);
  const [checkingBot, setCheckingBot] = useState(false);
  const [downloadingBot, setDownloadingBot] = useState(false);
  const [botStatus, setBotStatus] = useState<{
    checked: boolean;
    connected: boolean;
    text: string;
  } | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  const previewText = renderMessageTemplate(config.messageTemplate, {
    title: 'ASN Belajar Seri 52 — Contoh Pratinjau Format Pesan',
    series: 'BPSDM Jawa Timur',
    date: 'Kamis, 07 Jan 2027',
    time: '08:30 - 11:00 WIB',
    registrationDeadline: 'Hari H pukul 11:00 WIB',
    link: 'https://semestabangkom.id',
  });

  const activationText = 'I allow callmebot to send me messages';

  async function handleCopyText(text: string, setFlag: (v: boolean) => void) {
    try {
      await navigator.clipboard.writeText(text);
      setFlag(true);
      setTimeout(() => setFlag(false), 2000);
    } catch {
      // ignore clipboard error
    }
  }

  function extractPortFromUrl(rawUrl: string): number {
    try {
      const parsed = new URL(rawUrl.trim());
      const p = Number(parsed.port);
      return p >= 1024 && p <= 65535 ? p : 3100;
    } catch {
      return 3100;
    }
  }

  async function handleDownloadLocalBot() {
    setDownloadingBot(true);
    try {
      const port = extractPortFromUrl(config.localBotUrl);
      const token = config.localBotToken || generateLocalBotToken();
      if (!config.localBotToken) {
        onChangeConfig({ ...config, localBotToken: token });
      }
      const blob = await generateLocalBotZipBlob({ port, botToken: token });
      downloadBlob(blob, 'pantaubangkom-wa-bot.zip');
      onNotifyToast('Paket Bot WA Lokal (ZIP) berhasil diunduh.');
    } catch {
      onNotifyToast('Gagal membuat file ZIP Bot WA Lokal.', 'error');
    } finally {
      setDownloadingBot(false);
    }
  }

  async function handleCheckBotStatus() {
    const baseUrl = config.localBotUrl.trim().replace(/\/+$/, '');
    if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(baseUrl)) {
      setBotStatus({
        checked: true,
        connected: false,
        text: 'Alamat Bot Lokal harus memakai http://127.0.0.1:<port> atau http://localhost:<port>.',
      });
      return;
    }
    setCheckingBot(true);
    try {
      const res = await fetch(`${baseUrl}/health`, { method: 'GET' });
      const data = (await res.json()) as {
        ok?: boolean;
        connected?: boolean;
        sender?: string;
        status?: string;
      };
      if (res.ok && data.ok) {
        setBotStatus({
          checked: true,
          connected: Boolean(data.connected),
          text: data.connected
            ? `Bot aktif & WhatsApp pengirim terhubung (${data.sender || 'siap'}).`
            : data.status || 'Bot berjalan, menunggu scan QR WhatsApp nomor pengirim.',
        });
      } else {
        setBotStatus({
          checked: true,
          connected: false,
          text: 'Bot merespons tetapi status belum siap.',
        });
      }
    } catch {
      setBotStatus({
        checked: true,
        connected: false,
        text: 'Belum terhubung ke bot lokal. Pastikan MULAI_BOT.bat sedang berjalan di laptop ini.',
      });
    } finally {
      setCheckingBot(false);
    }
  }

  async function runTestWa() {
    setTestingWa(true);
    try {
      await onTestWhatsApp();
    } finally {
      setTestingWa(false);
    }
  }

  async function runTestNtfy() {
    setTestingNtfy(true);
    try {
      await onTestNtfy();
    } finally {
      setTestingNtfy(false);
    }
  }

  async function runTestSession() {
    setTestingSession(true);
    try {
      await onTestSessionExpired();
    } finally {
      setTestingSession(false);
    }
  }

  const providerTabs: Array<{ id: WaProvider; label: string }> = [
    { id: 'local_bot', label: 'Bot WA Lokal (Nomor Kedua)' },
    { id: 'callmebot', label: 'CallMeBot (Cadangan)' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Notifikasi WhatsApp & Cadangan</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Kirim pesan langsung dari nomor WA keduamu di laptop (stabil, tanpa antrean bot luar), atau pakai CallMeBot & ntfy.sh sebagai cadangan.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="space-y-6 lg:col-span-7">
          {/* WhatsApp Section */}
          <section className="rounded-xl border border-line bg-surface p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
              <div>
                <h2 className="text-base font-semibold text-ink">Pengirim WhatsApp</h2>
                <p className="text-xs text-ink-secondary">
                  Pilih metode pengiriman pesan ke nomor WhatsApp utama kamu.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-sm font-medium text-ink cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={config.waEnabled}
                  onChange={(e) => onChangeConfig({ ...config, waEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[#0F766E]"
                />
                Aktif
              </label>
            </div>

            {/* Provider Segmented Switch */}
            <div
              className="inline-flex w-full sm:w-auto flex-wrap items-center gap-1 rounded-lg bg-surface-muted p-1"
              role="tablist"
              aria-label="Pilih metode pengirim WhatsApp"
            >
              {providerTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={config.waProvider === tab.id}
                  onClick={() => onChangeConfig({ ...config, waProvider: tab.id })}
                  className={`flex-1 sm:flex-initial rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    config.waProvider === tab.id
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Common Recipient Number */}
            <label className="block text-sm">
              <span className="font-medium text-ink">Nomor WhatsApp Penerima Utama (tanpa +)</span>
              <input
                type="text"
                value={config.waPhone}
                onChange={(e) => onChangeConfig({ ...config, waPhone: e.target.value.replace(/[^0-9]/g, '') })}
                placeholder="6283834348889"
                className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 font-mono text-sm tabular-nums"
              />
              <span className="mt-1 block text-xs text-ink-muted">
                Nomor yang akan menerima info webinar (ganti angka 0 di depan dengan 62).
              </span>
            </label>

            {config.waProvider === 'local_bot' ? (
              <div className="space-y-4">
                <div className="rounded-lg bg-canvas p-4 text-xs text-ink-secondary space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-ink">Setup Bot WA Lokal (100% gratis di laptop, tanpa IP publik):</p>
                    <button
                      type="button"
                      onClick={handleDownloadLocalBot}
                      disabled={downloadingBot}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      {downloadingBot ? 'Menyiapkan...' : 'Unduh Bot WA Lokal (ZIP)'}
                    </button>
                  </div>
                  <ol className="list-decimal space-y-1.5 pl-4">
                    <li>
                      Pasang <span className="font-medium text-ink">Node.js LTS</span> sekali saja dari{' '}
                      <a
                        href="https://nodejs.org"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-accent underline hover:text-accent-hover"
                      >
                        nodejs.org
                      </a>
                      .
                    </li>
                    <li>
                      Ekstrak file ZIP di atas, lalu klik dua kali <span className="font-mono text-ink">MULAI_BOT.bat</span> (Windows) atau jalankan <span className="font-mono text-ink">sh mulai-bot.sh</span> (Mac/Linux).
                    </li>
                    <li>
                      Scan <span className="font-medium text-ink">QR Code</span> yang muncul memakai{' '}
                      <span className="font-medium text-ink">WhatsApp nomor kedua (pengirim)</span> → Perangkat Tertaut → Tautkan Perangkat.
                    </li>
                    <li>
                      Cukup scan 1× (sesi tersimpan lokal di folder <span className="font-mono text-ink">auth_info</span>). Bot hanya aktif di <span className="font-mono text-ink">127.0.0.1</span> laptop ini saja.
                    </li>
                  </ol>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block text-sm">
                    <span className="font-medium text-ink">Alamat Bot Lokal</span>
                    <input
                      type="text"
                      value={config.localBotUrl}
                      onChange={(e) => onChangeConfig({ ...config, localBotUrl: e.target.value.trim() })}
                      placeholder="http://127.0.0.1:3100"
                      className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 font-mono text-sm"
                    />
                    <span className="mt-1 block text-xs text-ink-muted">Default port 3100.</span>
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-ink">Token Keamanan Lokal</span>
                    <div className="mt-1 flex items-center gap-1.5">
                      <input
                        type="password"
                        value={config.localBotToken}
                        onChange={(e) => onChangeConfig({ ...config, localBotToken: e.target.value.trim() })}
                        className="w-full rounded-lg border border-line-strong px-3 py-2 font-mono text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => handleCopyText(config.localBotToken, setCopiedToken)}
                        title="Salin token"
                        className="rounded-lg border border-line-strong bg-surface p-2 text-ink-secondary hover:text-ink hover:bg-surface-muted cursor-pointer shrink-0"
                      >
                        {copiedToken ? <Check className="h-4 w-4 text-emerald-700" /> : <Copy className="h-4 w-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeConfig({ ...config, localBotToken: generateLocalBotToken() })}
                        title="Buat token baru"
                        className="rounded-lg border border-line-strong bg-surface p-2 text-ink-secondary hover:text-ink hover:bg-surface-muted cursor-pointer shrink-0"
                      >
                        <RefreshCw className="h-4 w-4" />
                      </button>
                    </div>
                    <span className="mt-1 block text-xs text-ink-muted">
                      Otomatis cocok dengan file <span className="font-mono">.env</span> di dalam ZIP bot.
                    </span>
                  </label>
                </div>

                {botStatus && (
                  <p
                    className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                      botStatus.connected
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}
                  >
                    {botStatus.text}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCheckBotStatus}
                    disabled={checkingBot}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                    {checkingBot ? 'Mengecek bot...' : 'Cek Status Bot'}
                  </button>
                  <button
                    type="button"
                    onClick={runTestWa}
                    disabled={testingWa}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    {testingWa ? 'Mengirim tes...' : 'Tes Kirim WA'}
                  </button>
                  <button
                    type="button"
                    onClick={runTestSession}
                    disabled={testingSession}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    {testingSession ? 'Mengirim...' : 'Tes Notif Sesi Habis'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-lg bg-canvas p-4 text-xs text-ink-secondary space-y-2">
                  <p className="font-semibold text-ink">Cara aktivasi CallMeBot (cadangan bila tidak memakai nomor kedua):</p>
                  <ol className="list-decimal space-y-1.5 pl-4">
                    <li>
                      Simpan nomor bot CallMeBot ke kontak HP Anda: <span className="font-mono text-ink">+34 644 99 26 98</span>{' '}
                      (jika penuh/tidak membalas, cek nomor bot terbaru di{' '}
                      <a
                        href="https://www.callmebot.com/blog/free-api-whatsapp-messages/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-accent underline hover:text-accent-hover"
                      >
                        callmebot.com
                      </a>
                      ).
                    </li>
                    <li>
                      Kirim pesan WhatsApp persis seperti ini ke kontak tersebut:
                      <span className="mt-1 flex flex-wrap items-center gap-2">
                        <code className="rounded bg-surface px-2 py-1 font-mono text-ink border border-line">
                          {activationText}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopyText(activationText, setCopiedCmd)}
                          className="inline-flex items-center gap-1 rounded border border-line-strong bg-surface px-2 py-1 text-ink hover:bg-surface-muted cursor-pointer"
                        >
                          {copiedCmd ? <Check className="h-3 w-3 text-emerald-700" /> : <Copy className="h-3 w-3" />}
                          {copiedCmd ? 'Disalin' : 'Salin'}
                        </button>
                      </span>
                    </li>
                    <li>Tunggu balasan kode <span className="font-medium text-ink">API Key</span> lalu tempel di bawah.</li>
                  </ol>
                </div>

                <label className="block text-sm">
                  <span className="font-medium text-ink">API Key CallMeBot</span>
                  <input
                    type="password"
                    value={config.waApiKey}
                    onChange={(e) => onChangeConfig({ ...config, waApiKey: e.target.value.trim() })}
                    placeholder="Contoh: 123456"
                    className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 font-mono text-sm"
                  />
                  <span className="mt-1 block text-xs text-ink-muted">Disimpan lokal di browser ini saja.</span>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={runTestWa}
                    disabled={testingWa}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    {testingWa ? 'Mengirim tes...' : 'Tes Kirim WA'}
                  </button>
                  <button
                    type="button"
                    onClick={runTestSession}
                    disabled={testingSession}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    {testingSession ? 'Mengirim...' : 'Tes Notif Sesi Habis'}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* ntfy backup */}
          <section className="rounded-xl border border-line bg-surface p-6 space-y-4">
            <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
              <div>
                <h2 className="text-base font-semibold text-ink">Cadangan Push HP (ntfy.sh — Gratis)</h2>
                <p className="text-xs text-ink-secondary">
                  Muncul instan di layar kunci HP dalam 1 detik tanpa antrean. Cukup install aplikasi ntfy dan subscribe topik ini.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-sm font-medium text-ink cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={config.ntfyEnabled}
                  onChange={(e) => onChangeConfig({ ...config, ntfyEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[#0F766E]"
                />
                Aktif
              </label>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="block flex-1 text-sm">
                <span className="font-medium text-ink">Nama Topik Unik</span>
                <input
                  type="text"
                  value={config.ntfyTopic}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      ntfyTopic: e.target.value.replace(/[^A-Za-z0-9_-]/g, ''),
                    })
                  }
                  placeholder="pantaubangkom-acak123"
                  className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 font-mono text-sm"
                />
              </label>
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, ntfyTopic: generateRandomNtfyTopic() })}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Buat topik acak
              </button>
              <button
                type="button"
                onClick={runTestNtfy}
                disabled={testingNtfy}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {testingNtfy ? 'Mengirim...' : 'Tes ntfy'}
              </button>
            </div>

            <label className="flex items-center gap-2 pt-2 text-sm text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={config.browserNotifEnabled}
                onChange={(e) => onChangeConfig({ ...config, browserNotifEnabled: e.target.checked })}
                className="h-4 w-4 accent-[#0F766E]"
              />
              Aktifkan juga pop-up notifikasi Chrome di layar laptop
            </label>
          </section>
        </div>

        {/* Right column: Message template & live bubble preview */}
        <section className="rounded-xl border border-line bg-surface p-6 space-y-4 lg:col-span-5">
          <div>
            <h2 className="text-base font-semibold text-ink">Template Pesan</h2>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Variabel tersedia:{' '}
              <span className="font-mono text-ink">{'{judul}'}</span> ·{' '}
              <span className="font-mono text-ink">{'{tanggal}'}</span> ·{' '}
              <span className="font-mono text-ink">{'{jam}'}</span> ·{' '}
              <span className="font-mono text-ink">{'{batas}'}</span> ·{' '}
              <span className="font-mono text-ink">{'{link}'}</span>
            </p>
          </div>

          <textarea
            rows={7}
            value={config.messageTemplate}
            onChange={(e) => onChangeConfig({ ...config, messageTemplate: e.target.value })}
            className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 font-mono text-xs leading-relaxed text-ink"
          />

          <div>
            <p className="text-xs font-medium text-ink-muted mb-2">Pratinjau di Layar WhatsApp</p>
            <div className="rounded-xl bg-[#EAE6DF] p-4">
              <div className="max-w-[92%] rounded-lg rounded-tl-none bg-white px-3.5 py-2.5 text-xs leading-relaxed text-ink whitespace-pre-line shadow-xs">
                {previewText}
                <div className="mt-1.5 text-right font-mono text-[10px] text-ink-muted tabular-nums">
                  09:14
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Delivery logs */}
      <section className="rounded-xl border border-line bg-surface">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-ink">Riwayat Pengiriman</h2>
            <p className="text-xs text-ink-secondary">Catatan percobaan kirim notifikasi dari dashboard ini.</p>
          </div>
          {logs.length > 0 && (
            <button
              type="button"
              onClick={onClearLogs}
              className="rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
            >
              Bersihkan
            </button>
          )}
        </div>

        {logs.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-ink-secondary">
            Belum ada riwayat pengiriman. Gunakan tombol Tes Kirim WA atau Tes ntfy untuk mencoba koneksi.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-medium text-ink-muted">
                  <th className="px-5 py-3">Waktu</th>
                  <th className="px-4 py-3">Kanal</th>
                  <th className="px-4 py-3">Tujuan</th>
                  <th className="px-4 py-3">Subjek</th>
                  <th className="px-5 py-3">Hasil</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {logs.map((entry) => (
                  <tr key={entry.id} className="text-xs">
                    <td className="px-5 py-3 font-mono text-ink-secondary tabular-nums whitespace-nowrap">
                      {formatShortDateTime(entry.timestamp)}
                    </td>
                    <td className="px-4 py-3 font-medium text-ink uppercase whitespace-nowrap">
                      {entry.channel === 'local_bot' ? 'BOT LOKAL' : entry.channel}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink-secondary whitespace-nowrap">
                      {entry.recipientMasked}
                    </td>
                    <td className="px-4 py-3 text-ink max-w-xs truncate">{entry.subject}</td>
                    <td className="px-5 py-3">
                      <span
                        className={`font-semibold ${
                          entry.status === 'success' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {entry.status === 'success' ? 'Berhasil' : 'Gagal'}
                      </span>
                      <span className="ml-2 text-ink-secondary">{entry.detail}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
