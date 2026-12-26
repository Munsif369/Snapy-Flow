import { useMemo, useState } from 'react';
import {
  Search,
  Bookmark,
  Download,
  Trash2,
  Film,
  Image as ImageIcon,
  Music,
  Upload,
  Check,
  CheckSquare,
  Square,
  X,
  HardDrive,
} from 'lucide-react';
import type { CaptionProject } from '../types/captions';
import { formatTimestamp } from '../lib/audioExtractor';
import { buildSrtContent, downloadTextFile, slugifyTitle } from '../lib/exporters';
import { applyTextCase, FONT_FAMILY_CSS, hexToRgba } from '../lib/presets';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

interface CreationsViewProps {
  projects: CaptionProject[];
  onOpen: (project: CaptionProject) => void;
  onToggleSave: (id: string) => void;
  onDelete: (id: string) => void;
  onDeleteMany?: (ids: string[]) => void;
  onImportNew: () => void;
}

export function CreationsView({
  projects,
  onOpen,
  onToggleSave,
  onDelete,
  onDeleteMany,
  onImportNew,
}: CreationsViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'pinned'>('all');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [pendingDelete, setPendingDelete] = useState<{ ids: string[]; label: string } | null>(null);

  const pinnedCount = useMemo(() => projects.filter((p) => p.isSaved).length, [projects]);

  const filtered = useMemo(() => {
    const base = filter === 'pinned' ? projects.filter((p) => p.isSaved) : projects;
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.language.toLowerCase().includes(q) ||
        p.segments.some((s) => s.text.toLowerCase().includes(q)),
    );
  }, [projects, filter, query]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  };

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((p) => selectedIds.has(p.id));

  const handleToggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((p) => p.id)));
    }
  };

  const handleConfirmPendingDelete = () => {
    if (!pendingDelete) return;
    const ids = pendingDelete.ids;
    setPendingDelete(null);
    if (ids.length > 1 && onDeleteMany) {
      onDeleteMany(ids);
    } else {
      ids.forEach((id) => onDelete(id));
    }
    setSelectedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
    if (selectMode) setSelectMode(false);
  };

  const formatDate = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    } catch {
      return '';
    }
  };

  return (
    <div className="animate-panel-in mx-auto w-full max-w-[1220px] space-y-5 px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
      {/* Header Row */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--fg)] sm:text-3xl">
            Creations
          </h1>
          <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-[var(--fg-muted)]">
            <HardDrive className="h-3.5 w-3.5 text-[#7C3AED]" aria-hidden="true" />
            All edits auto-save on this device only ({projects.length} saved)
          </p>
        </div>

        <button
          type="button"
          onClick={onImportNew}
          className="snapy-gradient-btn inline-flex min-h-[42px] items-center justify-center gap-2 rounded-2xl px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          New Import
        </button>
      </div>

      {/* Filter, Multi-Select & Search Bar */}
      {projects.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="neo-inset inline-flex w-fit gap-1 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    filter === 'all' ? 'snapy-gradient-btn' : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  All ({projects.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('pinned')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    filter === 'pinned'
                      ? 'snapy-gradient-btn'
                      : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  Pinned ({pinnedCount})
                </button>
              </div>

              <button
                type="button"
                onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-all cursor-pointer ${
                  selectMode ? 'snapy-gradient-btn' : 'neo-btn text-[var(--fg)]'
                }`}
              >
                {selectMode ? (
                  <>
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Done
                  </>
                ) : (
                  <>
                    <CheckSquare className="h-3.5 w-3.5 text-[#7C3AED]" aria-hidden="true" />
                    Select
                  </>
                )}
              </button>
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-subtle)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search titles or captions..."
                className="neo-inset-sm h-10 w-full rounded-xl pl-9 pr-3 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
              />
            </div>
          </div>

          {selectMode && filtered.length > 0 && (
            <div className="neo-card-sm flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleToggleSelectAll}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--fg)] hover:text-[#7C3AED] cursor-pointer"
                >
                  {allFilteredSelected ? (
                    <CheckSquare className="h-4 w-4 text-[#7C3AED]" aria-hidden="true" />
                  ) : (
                    <Square className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
                  )}
                  {allFilteredSelected ? 'Deselect All' : `Select All (${filtered.length})`}
                </button>
                <span className="text-xs text-[var(--fg-muted)] tabular-nums">
                  {selectedIds.size} selected
                </span>
              </div>

              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => {
                  const ids = Array.from(selectedIds);
                  setPendingDelete({
                    ids,
                    label:
                      ids.length === 1
                        ? projects.find((p) => p.id === ids[0])?.title || 'this creation'
                        : `${ids.length} selected creations`,
                  });
                }}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-red-600 px-3.5 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Delete Selected{selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="neo-card flex flex-col items-center justify-center rounded-3xl px-6 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-pill-bg)] text-[#7C3AED]">
            {filter === 'pinned' ? <Bookmark className="h-6 w-6" /> : <Film className="h-6 w-6" />}
          </div>
          <p className="mt-4 font-display text-lg font-semibold text-[var(--fg)]">
            {filter === 'pinned'
              ? 'No pinned creations yet'
              : projects.length === 0
                ? 'Your creations live here'
                : 'No matching creations'}
          </p>
          <p className="mt-1.5 max-w-sm text-sm text-[var(--fg-muted)]">
            {filter === 'pinned'
              ? 'Tap the bookmark icon on any creation to pin your favorites.'
              : 'Every video you import and edit automatically saves right here with its preview.'}
          </p>
          {filter === 'all' && projects.length === 0 && (
            <button
              type="button"
              onClick={onImportNew}
              className="snapy-gradient-btn mt-6 inline-flex min-h-[46px] items-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              Import First Clip
            </button>
          )}
        </div>
      ) : (
        /* Pinterest-Style Masonry Preview Grid */
        <div className="columns-2 gap-3 sm:gap-4 md:columns-3 xl:columns-4">
          {filtered.map((proj, idx) => {
            const sampleCue = proj.segments[0]?.text || proj.summary || proj.title;
            const snippet = sampleCue.split(/\s+/).slice(0, 6).join(' ');
            const cs = proj.style;
            const isSelected = selectedIds.has(proj.id);

            // Varied authentic ratios for visual Pinterest rhythm
            const naturalRatio = proj.aspectRatio
              ? proj.aspectRatio
              : proj.mediaKind === 'audio'
                ? idx % 2 === 0
                  ? 1
                  : 1.25
                : idx % 3 === 0
                  ? 0.72
                  : idx % 3 === 1
                    ? 1.55
                    : 0.92;

            // Clamp so cards stay balanced across mobile & desktop
            const safeRatio = Math.max(0.62, Math.min(1.78, naturalRatio));
            const bars = proj.waveform && proj.waveform.length > 0 ? proj.waveform.slice(0, 28) : [];

            return (
              <article
                key={proj.id}
                className={`neo-card-sm mb-3 break-inside-avoid overflow-hidden rounded-2xl transition-all sm:mb-4 group ${
                  selectMode && isSelected ? 'ring-2 ring-[#7C3AED]' : ''
                }`}
              >
                {/* Visual Preview Thumbnail with Styled Caption Overlay */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => (selectMode ? toggleSelect(proj.id) : onOpen(proj))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (selectMode) toggleSelect(proj.id);
                      else onOpen(proj);
                    }
                  }}
                  className="relative w-full cursor-pointer overflow-hidden bg-[#10131D]"
                  style={{ aspectRatio: String(safeRatio) }}
                >
                  {proj.thumbnailDataUrl ? (
                    <img
                      src={proj.thumbnailDataUrl}
                      alt={proj.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#1C1B33] via-[#13182A] to-[#0D1E2E] p-4">
                      {proj.mediaKind === 'audio' ? (
                        <>
                          <Music className="h-7 w-7 text-[#A78BFA]/85" aria-hidden="true" />
                          {bars.length > 0 && (
                            <div className="mt-3 flex h-8 w-full items-center justify-center gap-[2px]">
                              {bars.map((amp, bi) => (
                                <span
                                  key={bi}
                                  className="w-[3px] rounded-full bg-gradient-to-t from-[#7C3AED] to-[#22D3EE]"
                                  style={{ height: `${Math.max(18, Math.round(amp * 100))}%` }}
                                />
                              ))}
                            </div>
                          )}
                        </>
                      ) : proj.mediaKind === 'image' ? (
                        <ImageIcon className="h-8 w-8 text-white/45" aria-hidden="true" />
                      ) : (
                        <Film className="h-8 w-8 text-white/45" aria-hidden="true" />
                      )}
                    </div>
                  )}

                  {/* Contrast Scrim */}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/82 via-black/15 to-black/20" />

                  {/* Top Action Pills */}
                  <div className="absolute right-2 top-2 flex items-center gap-1.5">
                    {selectMode ? (
                      <span
                        aria-hidden="true"
                        className={`flex h-7 w-7 items-center justify-center rounded-full border-2 backdrop-blur-md transition-colors ${
                          isSelected
                            ? 'border-[#7C3AED] bg-[#7C3AED] text-white'
                            : 'border-white/80 bg-black/45 text-transparent'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={3} />
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSave(proj.id);
                        }}
                        aria-label={proj.isSaved ? 'Unpin creation' : 'Pin creation'}
                        className={`flex h-7 w-7 items-center justify-center rounded-full backdrop-blur-md transition-transform active:scale-90 cursor-pointer ${
                          proj.isSaved
                            ? 'bg-[#7C3AED] text-white'
                            : 'bg-black/45 text-white/90 hover:bg-black/65'
                        }`}
                      >
                        <Bookmark className={`h-3.5 w-3.5 ${proj.isSaved ? 'fill-current' : ''}`} />
                      </button>
                    )}
                  </div>

                  {/* Duration / Media Badge */}
                  <span className="absolute left-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-white backdrop-blur-sm">
                    {proj.mediaKind === 'image' ? 'Photo' : formatTimestamp(proj.durationSec)}
                  </span>

                  {/* Live Styled Caption Preview Overlay (only for video/audio captions) */}
                  {proj.mediaKind !== 'image' && (
                    <div className="pointer-events-none absolute inset-x-2.5 bottom-3 flex justify-center text-center">
                      <span
                        className="line-clamp-2 max-w-full rounded-md px-1.5 py-0.5 text-[11px] font-extrabold leading-tight sm:text-xs"
                        style={{
                          fontFamily: FONT_FAMILY_CSS[cs.fontFamily],
                          color: cs.useGradientHighlight ? '#FFFFFF' : cs.highlightColor || cs.textColor,
                          backgroundColor: cs.showBackground
                            ? hexToRgba(cs.backgroundColor, Math.min(0.85, cs.bgOpacity))
                            : 'transparent',
                          textShadow: '0 1px 6px rgba(0,0,0,0.9)',
                        }}
                      >
                        {applyTextCase(snippet, cs.textCase)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Card Meta Footer */}
                <div className="flex flex-col gap-1.5 p-2.5 sm:p-3">
                  <button
                    type="button"
                    onClick={() => onOpen(proj)}
                    className="truncate text-left font-display text-xs font-semibold text-[var(--fg)] hover:text-[#7C3AED] cursor-pointer sm:text-[13px]"
                  >
                    {proj.title}
                  </button>

                  <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--fg-muted)]">
                    <span className="truncate">
                      {proj.language} · {proj.segments.length} cues · {formatDate(proj.updatedAt)}
                    </span>

                    <div className="flex items-center gap-1 shrink-0">
                      {proj.segments.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadTextFile(
                              `${slugifyTitle(proj.title)}.srt`,
                              buildSrtContent(proj.segments),
                              'application/x-subrip;charset=utf-8',
                            )
                          }
                          aria-label={`Download ${proj.title} SRT`}
                          className="flex h-6 w-6 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--surface-alt)] hover:text-[#7C3AED] cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setPendingDelete({ ids: [proj.id], label: proj.title })}
                        aria-label={`Delete ${proj.title}`}
                        className="flex h-6 w-6 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-red-500/10 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(pendingDelete)}
        itemLabel={pendingDelete?.label || ''}
        count={pendingDelete?.ids.length || 1}
        onCancel={() => setPendingDelete(null)}
        onConfirmDelete={handleConfirmPendingDelete}
      />
    </div>
  );
}
