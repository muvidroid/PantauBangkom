import { useState } from 'react';
import { Download, Play, RotateCcw } from 'lucide-react';
import type { NotificationConfig, ParserConfig, ScheduleConfig } from '../types/app';
import { parseHtmlSnippetSafely } from '../utils/formatter';
import { DEFAULT_PARSER_CONFIG } from '../utils/storage';

interface ExtensionViewProps {
  schedule: ScheduleConfig;
  notifications: NotificationConfig;
  parser: ParserConfig;
  includeCredentialsInZip: boolean;
  onChangeIncludeCredentials: (val: boolean) => void;
  onChangeParser: (next: ParserConfig) => void;
  onDownloadExtension: () => void;
  isGeneratingZip: boolean;
}

export function ExtensionView({
  schedule,
  notifications,
  parser,
  includeCredentialsInZip,
  onChangeIncludeCredentials,
  onChangeParser,
  onDownloadExtension,
  isGeneratingZip,
}: ExtensionViewProps) {
  const [sampleHtml, setSampleHtml] = useState('');
  const [parseResult, setParseResult] = useState<{
    items: Array<{ title: string; date: string; posterUrl?: string; link?: string }>;
    error?: string;
  } | null>(null);

  const hasWaConfigured = Boolean(notifications.waPhone && notifications.waApiKey);

  function handleRunParserTest() {
    setParseResult(parseHtmlSnippetSafely(sampleHtml, parser));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Ekstensi Chrome Mandiri</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Unduh satu paket ZIP yang berjalan 100% lokal di Chrome laptop Anda — sudah memiliki dashboard sendiri tanpa server atau IP publik.
          </p>
        </div>
        <button
          type="button"
          onClick={onDownloadExtension}
          disabled={isGeneratingZip}
          className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          {isGeneratingZip ? 'Menyiapkan ZIP...' : 'Unduh Paket Ekstensi (ZIP)'}
        </button>
      </div>

      {/* Bundle summary & credential toggle */}
      <section className="rounded-xl border border-line bg-surface p-6 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 border-b border-line pb-5 text-sm">
          <div>
            <p className="text-xs font-medium text-ink-muted">Target Pemantauan</p>
            <p className="mt-1 font-mono text-xs text-ink break-all">{parser.targetUrl}</p>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Otomatis mengikuti redirect bertoken terbaru (token tidak disimpan).
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-ink-muted">Jadwal yang Dibundel</p>
            <p className="mt-1 font-medium text-ink tabular-nums">
              {schedule.frequencyMode === 'random_1_2'
                ? 'Acak 1× atau 2× / hari'
                : schedule.frequencyMode === 'always_1'
                ? 'Selalu 1× / hari'
                : 'Selalu 2× / hari'}
            </p>
            <p className="mt-0.5 text-xs text-ink-secondary tabular-nums">
              {String(schedule.startHour).padStart(2, '0')}:{String(schedule.startMinute).padStart(2, '0')}–
              {String(schedule.endHour).padStart(2, '0')}:{String(schedule.endMinute).padStart(2, '0')} · Hari aktif dipilih
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-ink-muted">Isi Paket ZIP</p>
            <p className="mt-1 text-ink">Manifest V3 + Dashboard Lokal</p>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Termasuk popup, offscreen DOM parser aman, ikon, dan panduan pasang.
            </p>
          </div>
        </div>

        <label className="flex items-start gap-2.5 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={includeCredentialsInZip}
            onChange={(e) => onChangeIncludeCredentials(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[#0F766E]"
          />
          <span>
            <span className="font-medium text-ink">
              Sertakan nomor WA & API Key CallMeBot saya ke dalam file ZIP
            </span>
            <span className="block text-xs text-ink-secondary">
              {hasWaConfigured
                ? 'Aktifkan hanya jika ZIP disimpan di laptop pribadi Anda. Jika dimatikan, Anda bisa mengisinya nanti langsung di dashboard ekstensi.'
                : 'Belum ada nomor WA/API Key terisi — Anda tetap bisa mengisinya nanti di dashboard ekstensi Chrome.'}
            </span>
          </span>
        </label>
      </section>

      {/* 3-step install guide */}
      <section className="rounded-xl border border-line bg-surface p-6">
        <h2 className="text-base font-semibold text-ink">Cara Pasang di Google Chrome (1 Menit)</h2>
        <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-3 text-sm">
          <div>
            <p className="font-mono text-xs font-semibold text-accent">Langkah 1</p>
            <p className="mt-1 font-semibold text-ink">Ekstrak file ZIP</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
              Simpan hasil ekstrak di folder permanen pada laptop (misalnya <span className="font-mono text-ink">Documents/PantauBangkom</span>). Jangan hapus folder itu selama ekstensi dipakai.
            </p>
          </div>
          <div>
            <p className="font-mono text-xs font-semibold text-accent">Langkah 2</p>
            <p className="mt-1 font-semibold text-ink">Buka halaman ekstensi Chrome</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
              Ketik <span className="font-mono text-ink">chrome://extensions</span> di address bar, nyalakan <span className="font-medium text-ink">Developer mode</span> di pojok kanan atas, lalu klik <span className="font-medium text-ink">Load unpacked</span>.
            </p>
          </div>
          <div>
            <p className="font-mono text-xs font-semibold text-accent">Langkah 3</p>
            <p className="mt-1 font-semibold text-ink">Pilih folder & sematkan ikon</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
              Pilih folder yang berisi <span className="font-mono text-ink">manifest.json</span>. Pastikan Anda sudah login Google di SemestaBangkom sekali, lalu klik <span className="font-medium text-ink">Cek Sekarang</span> untuk menguji.
            </p>
          </div>
        </div>
      </section>

      {/* Advanced HTML Selector & Tester */}
      <section className="rounded-xl border border-line bg-surface p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
          <div>
            <h2 className="text-base font-semibold text-ink">Penyesuaian & Uji Pembaca Halaman (Opsional)</h2>
            <p className="text-xs text-ink-secondary">
              Jika struktur HTML halaman setelah login di SemestaBangkom berubah, Anda bisa menyesuaikan selector CSS dan mengujinya secara aman di sini.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChangeParser(DEFAULT_PARSER_CONFIG)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset default
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
          <label className="block">
            <span className="font-medium text-ink">URL Utama (otomatis redirect ke halaman webinar)</span>
            <input
              type="url"
              value={parser.targetUrl}
              onChange={(e) => onChangeParser({ ...parser, targetUrl: e.target.value.trim() })}
              className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 font-mono text-ink"
            />
          </label>
          <label className="block">
            <span className="font-medium text-ink">URL Cadangan (tanpa token)</span>
            <input
              type="url"
              value={parser.fallbackUrl}
              onChange={(e) => onChangeParser({ ...parser, fallbackUrl: e.target.value.trim() })}
              className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 font-mono text-ink"
            />
          </label>
          <label className="block">
            <span className="font-medium text-ink">Selector Baris / Kartu Webinar</span>
            <input
              type="text"
              value={parser.itemSelector}
              onChange={(e) => onChangeParser({ ...parser, itemSelector: e.target.value })}
              className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 font-mono text-ink"
            />
          </label>
          <label className="block">
            <span className="font-medium text-ink">Selector Judul</span>
            <input
              type="text"
              value={parser.titleSelector}
              onChange={(e) => onChangeParser({ ...parser, titleSelector: e.target.value })}
              className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 font-mono text-ink"
            />
          </label>
          <label className="block">
            <span className="font-medium text-ink">Selector Tanggal</span>
            <input
              type="text"
              value={parser.dateSelector}
              onChange={(e) => onChangeParser({ ...parser, dateSelector: e.target.value })}
              className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 font-mono text-ink"
            />
          </label>
          <label className="block">
            <span className="font-medium text-ink">Selector Poster & Link</span>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <input
                type="text"
                value={parser.posterSelector}
                onChange={(e) => onChangeParser({ ...parser, posterSelector: e.target.value })}
                placeholder="img"
                className="w-full rounded-lg border border-line-strong px-3 py-2 font-mono text-ink"
              />
              <input
                type="text"
                value={parser.linkSelector}
                onChange={(e) => onChangeParser({ ...parser, linkSelector: e.target.value })}
                placeholder="a[href]"
                className="w-full rounded-lg border border-line-strong px-3 py-2 font-mono text-ink"
              />
            </div>
          </label>
        </div>

        <div className="space-y-2 pt-2">
          <label className="block text-xs font-medium text-ink">
            Tempel contoh potongan HTML halaman webinar untuk menguji selector:
          </label>
          <textarea
            rows={4}
            value={sampleHtml}
            onChange={(e) => setSampleHtml(e.target.value)}
            placeholder='<div class="card"><h3>ASN Belajar Seri 52</h3><time>2027-01-07</time><img src="/poster.jpg"><a href="/detail">Detail</a></div>'
            className="w-full rounded-lg border border-line-strong bg-canvas px-3 py-2 font-mono text-xs text-ink"
          />
          <button
            type="button"
            onClick={handleRunParserTest}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Uji Pembacaan HTML
          </button>
        </div>

        {parseResult && (
          <div className="rounded-lg border border-line bg-canvas p-4 text-xs">
            {parseResult.error ? (
              <p className="font-medium text-red-700">{parseResult.error}</p>
            ) : parseResult.items.length === 0 ? (
              <p className="text-ink-secondary">
                Belum ada item cocok. Coba periksa kembali selector baris/kartu di atas.
              </p>
            ) : (
              <div className="space-y-2">
                <p className="font-semibold text-emerald-700">
                  Berhasil membaca {parseResult.items.length} item:
                </p>
                <ul className="divide-y divide-line">
                  {parseResult.items.map((item, idx) => (
                    <li key={`${item.title}-${idx}`} className="py-2">
                      <p className="font-semibold text-ink">{item.title}</p>
                      <p className="text-ink-secondary tabular-nums">
                        Tanggal: {item.date}
                        {item.posterUrl ? ` · Poster ditemukan` : ''}
                        {item.link ? ` · Link ditemukan` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Honest architecture comparison note */}
      <section className="rounded-xl border border-line bg-surface p-5 text-xs text-ink-secondary leading-relaxed">
        <p className="font-semibold text-ink">Catatan Keamanan & Privasi</p>
        <p className="mt-1">
          Ekstensi tidak pernah meminta password Google Anda dan tidak menyimpan parameter <span className="font-mono text-ink">?token=</span> secara permanen. Setiap kali mengecek, ekstensi mengakses alamat utama SemestaBangkom menggunakan sesi login Chrome Anda sendiri sehingga server otomatis mengarahkan ke tautan bertoken yang terbaru.
        </p>
      </section>
    </div>
  );
}
