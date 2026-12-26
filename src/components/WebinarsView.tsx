import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CalendarPlus,
  Download,
  ExternalLink,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ExtensionExportData, WebinarItem } from '../types/app';
import {
  buildGoogleCalendarUrl,
  computeWebinarKey,
  downloadIcsFile,
  formatDisplayDate,
  isUpcomingWebinar,
  sanitizeUrl,
} from '../utils/formatter';

interface WebinarsViewProps {
  webinars: WebinarItem[];
  onAddWebinar: (item: WebinarItem) => void;
  onDeleteWebinar: (id: string) => void;
  onToggleNotified: (id: string) => void;
  onSendNotification: (item: WebinarItem) => Promise<void>;
  onImportWebinars: (items: WebinarItem[]) => void;
  isAddModalOpen: boolean;
  onSetAddModalOpen: (open: boolean) => void;
}

type FilterMode = 'all' | 'upcoming' | 'unnotified' | 'notified';

export function WebinarsView({
  webinars,
  onAddWebinar,
  onDeleteWebinar,
  onToggleNotified,
  onSendNotification,
  onImportWebinars,
  isAddModalOpen,
  onSetAddModalOpen,
}: WebinarsViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [selected, setSelected] = useState<WebinarItem | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [importError, setImportError] = useState('');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Add form state
  const [formTitle, setFormTitle] = useState('');
  const [formSeries, setFormSeries] = useState('');
  const [formDate, setFormDate] = useState('');
  const [formTime, setFormTime] = useState('08:30 - 11:00 WIB');
  const [formDeadline, setFormDeadline] = useState('');
  const [formLink, setFormLink] = useState('https://semestabangkom.id');
  const [formPoster, setFormPoster] = useState('');
  const [formNotes, setFormNotes] = useState('');

  const filtered = webinars.filter((item) => {
    if (filter === 'upcoming' && !isUpcomingWebinar(item)) return false;
    if (filter === 'unnotified' && item.notifiedAt) return false;
    if (filter === 'notified' && !item.notifiedAt) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        (item.series || '').toLowerCase().includes(q) ||
        item.date.toLowerCase().includes(q)
      );
    }
    return true;
  });

  function resetForm() {
    setFormTitle('');
    setFormSeries('');
    setFormDate('');
    setFormTime('08:30 - 11:00 WIB');
    setFormDeadline('');
    setFormLink('https://semestabangkom.id');
    setFormPoster('');
    setFormNotes('');
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!formTitle.trim()) return;
    const dateVal = formDate.trim() || new Date().toISOString().slice(0, 10);
    const item: WebinarItem = {
      id: computeWebinarKey(formTitle.trim(), dateVal),
      title: formTitle.trim(),
      series: formSeries.trim() || undefined,
      date: dateVal,
      time: formTime.trim() || undefined,
      registrationDeadline: formDeadline.trim() || undefined,
      link: sanitizeUrl(formLink) || 'https://semestabangkom.id',
      posterUrl: sanitizeUrl(formPoster),
      notes: formNotes.trim() || undefined,
      source: 'manual',
      detectedAt: new Date().toISOString(),
    };
    onAddWebinar(item);
    resetForm();
    onSetAddModalOpen(false);
  }

  function handleExportJson() {
    const payload: ExtensionExportData = {
      version: 1,
      exportedAt: new Date().toISOString(),
      webinars,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arsip-webinar-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    setImportError('');
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as Partial<ExtensionExportData>;
        const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.webinars) ? parsed.webinars : null;
        if (!list) {
          setImportError('Format file JSON tidak dikenali. Gunakan file hasil ekspor dari Ekstensi Chrome PantauBangkom.');
          return;
        }
        const cleaned: WebinarItem[] = list
          .filter((item): item is WebinarItem => Boolean(item && typeof item.title === 'string'))
          .map((item) => ({
            id: item.id || computeWebinarKey(item.title, item.date || ''),
            title: item.title.slice(0, 200),
            series: typeof item.series === 'string' ? item.series.slice(0, 100) : undefined,
            date: typeof item.date === 'string' ? item.date : new Date().toISOString().slice(0, 10),
            time: typeof item.time === 'string' ? item.time.slice(0, 80) : undefined,
            registrationDeadline:
              typeof item.registrationDeadline === 'string' ? item.registrationDeadline.slice(0, 100) : undefined,
            link: sanitizeUrl(item.link) || 'https://semestabangkom.id',
            posterUrl: sanitizeUrl(item.posterUrl),
            notes: typeof item.notes === 'string' ? item.notes.slice(0, 400) : undefined,
            source: 'import',
            notifiedAt: typeof item.notifiedAt === 'string' ? item.notifiedAt : undefined,
            detectedAt: typeof item.detectedAt === 'string' ? item.detectedAt : new Date().toISOString(),
          }));
        onImportWebinars(cleaned);
      } catch {
        setImportError('Gagal membaca file JSON. Pastikan file tidak rusak.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  async function triggerSend(item: WebinarItem) {
    setSendingId(item.id);
    try {
      await onSendNotification(item);
    } finally {
      setSendingId(null);
    }
  }

  const filterTabs: Array<{ id: FilterMode; label: string }> = [
    { id: 'all', label: 'Semua' },
    { id: 'upcoming', label: 'Mendatang' },
    { id: 'unnotified', label: 'Belum Dinotif' },
    { id: 'notified', label: 'Sudah Dinotif' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Arsip Webinar</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Daftar webinar yang diimpor dari Ekstensi Chrome atau dicatat manual untuk dikirim ke WhatsApp & kalender.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted cursor-pointer whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Impor JSON
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={webinars.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Ekspor JSON
          </button>
          <button
            type="button"
            onClick={() => onSetAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Tambah Webinar
          </button>
        </div>
      </div>

      {importError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {importError}
        </div>
      )}

      {/* Search + filter bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul, seri, atau tanggal..."
            className="w-full rounded-lg border border-line-strong bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-surface-muted p-1" role="tablist" aria-label="Filter webinar">
            {filterTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter === tab.id}
                onClick={() => setFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  filter === tab.id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-surface-muted p-1">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Tampilan tabel"
              className={`rounded-md p-1.5 cursor-pointer ${
                viewMode === 'table' ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Tampilan poster"
              className={`rounded-md p-1.5 cursor-pointer ${
                viewMode === 'grid' ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Empty state */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface px-6 py-12 text-center">
          <ImageIcon className="mx-auto h-8 w-8 text-ink-muted" aria-hidden="true" />
          <p className="mt-3 text-base font-semibold text-ink">
            {webinars.length === 0 ? 'Arsip masih kosong' : 'Tidak ada webinar yang cocok'}
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-ink-secondary">
            {webinars.length === 0
              ? 'Ekspor file JSON dari dashboard Ekstensi Chrome lalu klik Impor JSON, atau tambahkan webinar secara manual.'
              : 'Coba ubah kata kunci pencarian atau filter status di atas.'}
          </p>
          {webinars.length === 0 && (
            <button
              type="button"
              onClick={() => onSetAddModalOpen(true)}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-hover cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah Webinar Manual
            </button>
          )}
        </div>
      ) : viewMode === 'table' ? (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs font-medium text-ink-muted">
                <th className="px-5 py-3">Webinar</th>
                <th className="px-4 py-3 whitespace-nowrap">Tanggal & Jam</th>
                <th className="px-4 py-3 whitespace-nowrap">Status Notif</th>
                <th className="px-5 py-3 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-canvas transition-colors">
                  <td className="px-5 py-3.5 max-w-sm">
                    <button
                      type="button"
                      onClick={() => setSelected(item)}
                      className="text-left font-semibold text-ink hover:text-accent cursor-pointer line-clamp-1"
                    >
                      {item.title}
                    </button>
                    <p className="mt-0.5 text-xs text-ink-secondary">
                      {item.series ? `${item.series} · ` : ''}
                      Sumber: {item.source === 'extension' ? 'Ekstensi' : item.source === 'import' ? 'Impor JSON' : 'Manual'}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-ink-secondary tabular-nums whitespace-nowrap">
                    <div className="font-medium text-ink">{formatDisplayDate(item.date)}</div>
                    <div>{item.time || 'Lihat detail'}</div>
                  </td>
                  <td className="px-4 py-3.5 text-xs whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onToggleNotified(item.id)}
                      className={`font-medium cursor-pointer hover:underline ${
                        item.notifiedAt ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {item.notifiedAt ? 'Sudah dinotif' : 'Belum dinotif'}
                    </button>
                  </td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => triggerSend(item)}
                        disabled={sendingId === item.id}
                        title="Kirim notifikasi sekarang"
                        className="inline-flex items-center gap-1 rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        {sendingId === item.id ? 'Mengirim' : 'Kirim WA'}
                      </button>
                      <a
                        href={buildGoogleCalendarUrl(item)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Tambah ke Google Calendar"
                        className="rounded-md border border-line-strong bg-surface p-1.5 text-ink-secondary hover:text-ink hover:bg-surface-muted"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                      <button
                        type="button"
                        onClick={() => onDeleteWebinar(item.id)}
                        title="Hapus dari arsip"
                        className="rounded-md border border-line-strong bg-surface p-1.5 text-ink-secondary hover:text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const showPoster = item.posterUrl && !brokenImages[item.id];
            return (
              <article key={item.id} className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface">
                <div className="relative aspect-[4/3] bg-surface-muted flex items-center justify-center overflow-hidden">
                  {showPoster ? (
                    <img
                      src={item.posterUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      onError={() => setBrokenImages((prev) => ({ ...prev, [item.id]: true }))}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center px-6 text-center">
                      <ImageIcon className="h-6 w-6 text-ink-muted" aria-hidden="true" />
                      <p className="mt-2 text-xs font-medium text-ink-secondary line-clamp-2">
                        {item.series || 'Poster belum tersedia'}
                      </p>
                    </div>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <p className="text-xs text-ink-muted tabular-nums">
                    {formatDisplayDate(item.date)}
                    {item.time ? ` · ${item.time}` : ''}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSelected(item)}
                    className="mt-1.5 text-left text-sm font-semibold text-ink hover:text-accent cursor-pointer line-clamp-2"
                  >
                    {item.title}
                  </button>
                  <div className="mt-auto pt-4 flex items-center justify-between gap-2 border-t border-line text-xs">
                    <span className={item.notifiedAt ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                      {item.notifiedAt ? 'Sudah dinotif' : 'Belum dinotif'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => triggerSend(item)}
                        disabled={sendingId === item.id}
                        className="font-medium text-accent hover:text-accent-hover cursor-pointer"
                      >
                        {sendingId === item.id ? 'Mengirim...' : 'Kirim WA'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteWebinar(item.id)}
                        className="text-ink-muted hover:text-red-700 cursor-pointer"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Detail modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-xl border border-line bg-surface p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-ink-muted">
                  {selected.series || 'SemestaBangkom'} · {selected.notifiedAt ? 'Sudah dinotif' : 'Belum dinotif'}
                </p>
                <h2 className="mt-1 text-lg font-bold text-ink">{selected.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Tutup"
                className="rounded-md p-1 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {selected.posterUrl && !brokenImages[selected.id] && (
              <div className="mt-4 overflow-hidden rounded-lg border border-line bg-surface-muted">
                <img
                  src={selected.posterUrl}
                  alt={selected.title}
                  referrerPolicy="no-referrer"
                  onError={() => setBrokenImages((prev) => ({ ...prev, [selected.id]: true }))}
                  className="max-h-72 w-full object-contain"
                />
              </div>
            )}

            <dl className="mt-4 divide-y divide-line text-sm">
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ink-muted">Tanggal</dt>
                <dd className="text-right font-medium text-ink tabular-nums">{formatDisplayDate(selected.date)}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ink-muted">Waktu</dt>
                <dd className="text-right font-medium text-ink tabular-nums">{selected.time || '—'}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ink-muted">Batas daftar</dt>
                <dd className="text-right font-medium text-ink tabular-nums">{selected.registrationDeadline || '—'}</dd>
              </div>
              {selected.notes && (
                <div className="py-2.5">
                  <dt className="text-ink-muted">Catatan</dt>
                  <dd className="mt-1 text-ink">{selected.notes}</dd>
                </div>
              )}
            </dl>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => triggerSend(selected)}
                disabled={sendingId === selected.id}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Kirim ke WA / ntfy
              </button>
              <a
                href={buildGoogleCalendarUrl(selected)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted"
              >
                <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                Google Calendar
              </a>
              <button
                type="button"
                onClick={() => downloadIcsFile(selected)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
              >
                Unduh .ics
              </button>
              {sanitizeUrl(selected.link) && (
                <a
                  href={sanitizeUrl(selected.link)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:text-accent-hover ml-auto"
                >
                  Buka situs
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Manual add modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-lg rounded-xl border border-line bg-surface p-6 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">Catat Webinar Manual</h2>
              <button
                type="button"
                onClick={() => onSetAddModalOpen(false)}
                aria-label="Tutup"
                className="rounded-md p-1 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm">
              <label className="block">
                <span className="font-medium text-ink">Judul Webinar</span>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Contoh: ASN Belajar Seri 52 — Manajemen Risiko"
                  className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="font-medium text-ink">Tanggal</span>
                  <input
                    type="date"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-ink">Waktu</span>
                  <input
                    type="text"
                    value={formTime}
                    onChange={(e) => setFormTime(e.target.value)}
                    placeholder="08:30 - 11:00 WIB"
                    className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="font-medium text-ink">Seri / Penyelenggara</span>
                  <input
                    type="text"
                    value={formSeries}
                    onChange={(e) => setFormSeries(e.target.value)}
                    placeholder="BPSDM Jatim"
                    className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-ink">Batas Pendaftaran</span>
                  <input
                    type="text"
                    value={formDeadline}
                    onChange={(e) => setFormDeadline(e.target.value)}
                    placeholder="Hari H pukul 11:00 WIB"
                    className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2"
                  />
                </label>
              </div>

              <label className="block">
                <span className="font-medium text-ink">Tautan Halaman Webinar</span>
                <input
                  type="url"
                  value={formLink}
                  onChange={(e) => setFormLink(e.target.value)}
                  placeholder="https://semestabangkom.id"
                  className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="font-medium text-ink">URL Gambar Poster (opsional)</span>
                <input
                  type="url"
                  value={formPoster}
                  onChange={(e) => setFormPoster(e.target.value)}
                  placeholder="https://..."
                  className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="font-medium text-ink">Catatan (opsional)</span>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Catatan presensi / virtual background..."
                  className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2"
                />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => onSetAddModalOpen(false)}
                className="rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-surface-muted cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover cursor-pointer"
              >
                Simpan ke Arsip
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
