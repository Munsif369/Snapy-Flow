import { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Trash2,
  Scissors,
  Merge,
  Globe,
  Wand2,
  Loader2,
  Minus,
  Replace,
} from 'lucide-react';
import type { CaptionSegment } from '../types/captions';
import { formatTimestamp } from '../lib/audioExtractor';
import { LANGUAGE_GROUPS } from '../lib/presets';
import { rebuildWordTimings } from '../lib/exporters';

interface TranscriptPanelProps {
  segments: CaptionSegment[];
  activeSegmentId: string | null;
  currentTime: number;
  duration: number;
  isBusy: boolean;
  onSeek: (time: number) => void;
  onUpdateSegments: (next: CaptionSegment[]) => void;
  onTranslate: (targetLanguage: string) => Promise<void>;
  onReformat: (preset: 'reels' | 'single' | 'balanced' | 'subtitle' | 'clean') => Promise<void>;
}

export function TranscriptPanel({
  segments,
  activeSegmentId,
  currentTime,
  duration,
  isBusy,
  onSeek,
  onUpdateSegments,
  onTranslate,
  onReformat,
}: TranscriptPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [showReplace, setShowReplace] = useState(false);
  const [targetLang, setTargetLang] = useState('Hinglish');

  const translateGroups = useMemo(
    () =>
      LANGUAGE_GROUPS.map((g) => ({
        group: g.group,
        options: g.options.filter((o) => o.value !== 'auto'),
      })),
    [],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return segments;
    return segments.filter(
      (s) => s.text.toLowerCase().includes(q) || (s.speaker && s.speaker.toLowerCase().includes(q)),
    );
  }, [segments, searchQuery]);

  const updateText = (id: string, newText: string) => {
    onUpdateSegments(
      segments.map((s) =>
        s.id === id
          ? { ...s, text: newText, words: rebuildWordTimings(newText, s.start, s.end) }
          : s,
      ),
    );
  };

  const nudgeTime = (id: string, field: 'start' | 'end', delta: number) => {
    onUpdateSegments(
      segments.map((s) => {
        if (s.id !== id) return s;
        let start = s.start;
        let end = s.end;
        if (field === 'start') {
          start = Math.max(0, Math.min(end - 0.2, Number((start + delta).toFixed(2))));
        } else {
          const cap = duration > 0 ? duration : end + 5;
          end = Math.min(cap, Math.max(start + 0.2, Number((end + delta).toFixed(2))));
        }
        return { ...s, start, end, words: rebuildWordTimings(s.text, start, end) };
      }),
    );
  };

  const splitSegment = (id: string) => {
    const idx = segments.findIndex((s) => s.id === id);
    if (idx === -1) return;
    const seg = segments[idx];
    const words = seg.text.trim().split(/\s+/).filter(Boolean);
    if (words.length < 2) return;
    const mid = Math.ceil(words.length / 2);
    const leftText = words.slice(0, mid).join(' ');
    const rightText = words.slice(mid).join(' ');
    const ratio = mid / words.length;
    const splitTime = Number((seg.start + (seg.end - seg.start) * ratio).toFixed(2));

    const left: CaptionSegment = {
      id: `${seg.id}-a-${Date.now()}`,
      start: seg.start,
      end: splitTime,
      text: leftText,
      speaker: seg.speaker,
      words: rebuildWordTimings(leftText, seg.start, splitTime),
    };
    const right: CaptionSegment = {
      id: `${seg.id}-b-${Date.now()}`,
      start: splitTime,
      end: seg.end,
      text: rightText,
      speaker: seg.speaker,
      words: rebuildWordTimings(rightText, splitTime, seg.end),
    };
    const next = [...segments];
    next.splice(idx, 1, left, right);
    onUpdateSegments(next);
  };

  const mergeWithNext = (id: string) => {
    const idx = segments.findIndex((s) => s.id === id);
    if (idx === -1 || idx >= segments.length - 1) return;
    const a = segments[idx];
    const b = segments[idx + 1];
    const combinedText = `${a.text.trim()} ${b.text.trim()}`.trim();
    const merged: CaptionSegment = {
      id: a.id,
      start: a.start,
      end: b.end,
      text: combinedText,
      speaker: a.speaker || b.speaker,
      words: rebuildWordTimings(combinedText, a.start, b.end),
    };
    const next = [...segments];
    next.splice(idx, 2, merged);
    onUpdateSegments(next);
  };

  const removeSegment = (id: string) => {
    onUpdateSegments(segments.filter((s) => s.id !== id));
  };

  const addSegmentAtPlayhead = () => {
    const start = Number(Math.max(0, currentTime).toFixed(2));
    const end = Number(Math.min(duration > 0 ? duration : start + 2.5, start + 2.5).toFixed(2));
    const newSeg: CaptionSegment = {
      id: `seg-custom-${Date.now()}`,
      start,
      end: Math.max(start + 0.5, end),
      text: 'New caption line',
      words: rebuildWordTimings('New caption line', start, Math.max(start + 0.5, end)),
    };
    const next = [...segments, newSeg].sort((a, b) => a.start - b.start);
    onUpdateSegments(next);
  };

  const handleReplaceAll = () => {
    const find = searchQuery.trim();
    if (!find) return;
    const regex = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    onUpdateSegments(
      segments.map((s) => {
        const updated = s.text.replace(regex, replaceQuery);
        if (updated === s.text) return s;
        return { ...s, text: updated, words: rebuildWordTimings(updated, s.start, s.end) };
      }),
    );
  };

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-col gap-2.5 border-b border-[var(--border-divider)] pb-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fg-subtle)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search captions..."
              className="neo-inset-sm h-9 w-full rounded-xl pl-8 pr-3 text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:outline-none focus:ring-2 focus:ring-[#06B6D4]"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowReplace((v) => !v)}
            className={`flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              showReplace ? 'neo-inset-sm text-[#06B6D4]' : 'neo-btn text-[var(--fg-muted)]'
            }`}
          >
            <Replace className="h-3.5 w-3.5" aria-hidden="true" />
            Replace
          </button>
          <button
            type="button"
            onClick={addSegmentAtPlayhead}
            className="neo-btn flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add
          </button>
        </div>

        {showReplace && (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={replaceQuery}
              onChange={(e) => setReplaceQuery(e.target.value)}
              placeholder="Replace matches with..."
              className="neo-inset-sm h-9 flex-1 rounded-xl px-3 text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleReplaceAll}
              disabled={!searchQuery.trim()}
              className="neo-btn h-9 rounded-xl px-3 text-xs font-medium disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Replace all
            </button>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 shrink-0 text-[#06B6D4]" aria-hidden="true" />
            <select
              aria-label="Translate target language"
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="neo-inset-sm h-9 flex-1 rounded-xl px-2 text-xs text-[var(--fg)] focus:outline-none"
            >
              {translateGroups.map((grp) => (
                <optgroup key={grp.group} label={grp.group}>
                  {grp.options.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <button
              type="button"
              disabled={isBusy || segments.length === 0}
              onClick={() => onTranslate(targetLang)}
              className="snapy-gradient-btn h-9 rounded-xl px-3 text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Translate'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Wand2 className="h-3.5 w-3.5 text-[#7C3AED]" aria-hidden="true" />
            {([
              { id: 'clean', label: 'Clean fillers' },
              { id: 'single', label: '1–2 words' },
              { id: 'reels', label: 'Reels 2–4w' },
              { id: 'subtitle', label: 'Subtitles' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={isBusy || segments.length === 0}
                onClick={() => onReformat(opt.id)}
                className="neo-btn h-7 rounded-lg px-2 text-[11px] font-medium disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto pr-1 max-h-[540px] lg:max-h-[calc(100vh-280px)]">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-[var(--fg-muted)]">
            {searchQuery ? 'No matching captions.' : 'No captions yet.'}
          </div>
        ) : (
          filtered.map((seg, idx) => {
            const isActive = seg.id === activeSegmentId;
            return (
              <div
                key={seg.id}
                className={`rounded-xl p-3 transition-all ${
                  isActive ? 'neo-inset ring-1 ring-[#06B6D4]/55' : 'neo-inset-sm'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
                    <button
                      type="button"
                      onClick={() => onSeek(seg.start)}
                      className={`font-semibold cursor-pointer hover:underline ${
                        isActive ? 'text-[#06B6D4]' : 'text-[var(--fg)]'
                      }`}
                    >
                      {formatTimestamp(seg.start)}
                    </button>
                    <div className="flex items-center gap-0.5 text-[var(--fg-subtle)]">
                      <button type="button" onClick={() => nudgeTime(seg.id, 'start', -0.2)} className="rounded p-0.5 hover:text-[var(--fg)] cursor-pointer" aria-label="Shift start earlier"><Minus className="h-2.5 w-2.5" /></button>
                      <button type="button" onClick={() => nudgeTime(seg.id, 'start', 0.2)} className="rounded p-0.5 hover:text-[var(--fg)] cursor-pointer" aria-label="Shift start later"><Plus className="h-2.5 w-2.5" /></button>
                    </div>
                    <span className="text-[var(--fg-subtle)]">→</span>
                    <span className="text-[var(--fg-muted)]">{formatTimestamp(seg.end)}</span>
                    <div className="flex items-center gap-0.5 text-[var(--fg-subtle)]">
                      <button type="button" onClick={() => nudgeTime(seg.id, 'end', -0.2)} className="rounded p-0.5 hover:text-[var(--fg)] cursor-pointer" aria-label="Shorten end"><Minus className="h-2.5 w-2.5" /></button>
                      <button type="button" onClick={() => nudgeTime(seg.id, 'end', 0.2)} className="rounded p-0.5 hover:text-[var(--fg)] cursor-pointer" aria-label="Extend end"><Plus className="h-2.5 w-2.5" /></button>
                    </div>
                    {seg.speaker && (
                      <span className="ml-1 font-sans text-[11px] font-medium text-[#7C3AED] dark:text-[#A78BFA]">
                        · {seg.speaker}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => splitSegment(seg.id)} className="rounded p-1.5 text-[var(--fg-subtle)] hover:text-[var(--fg)] cursor-pointer" aria-label="Split cue"><Scissors className="h-3.5 w-3.5" /></button>
                    {idx < filtered.length - 1 && !searchQuery && (
                      <button type="button" onClick={() => mergeWithNext(seg.id)} className="rounded p-1.5 text-[var(--fg-subtle)] hover:text-[var(--fg)] cursor-pointer" aria-label="Merge with next cue"><Merge className="h-3.5 w-3.5" /></button>
                    )}
                    <button type="button" onClick={() => removeSegment(seg.id)} className="rounded p-1.5 text-[var(--fg-subtle)] hover:text-red-500 cursor-pointer" aria-label="Delete cue"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>

                <textarea
                  value={seg.text}
                  rows={2}
                  onFocus={() => onSeek(seg.start)}
                  onChange={(e) => updateText(seg.id, e.target.value)}
                  className="mt-2 w-full resize-none rounded-lg bg-transparent px-1 py-0.5 text-sm leading-snug text-[var(--fg)] focus:outline-none"
                />
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
