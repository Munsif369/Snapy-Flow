import { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Film,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { TimelineClip } from '../types/captions';
import { formatTimestamp } from '../lib/audioExtractor';

interface ClipTimelineStripProps {
  clips: TimelineClip[];
  activeClipId: string | null;
  totalDurationSec: number;
  onSelectClip: (clipId: string) => void;
  onAddClips: (files: File[]) => void;
  onMoveClip: (fromIndex: number, toIndex: number) => void;
  onReplaceClip: (clipId: string, file: File) => void;
  onDeleteClip: (clipId: string) => void;
}

/**
 * Always-visible CapCut-style horizontal video clip timeline strip.
 * Lets users add as many clips as they want, jump to any clip, drag-and-drop
 * or nudge clips left/right to reorder, replace a clip in place, or remove clips.
 */
export function ClipTimelineStrip({
  clips,
  activeClipId,
  totalDurationSec,
  onSelectClip,
  onAddClips,
  onMoveClip,
  onReplaceClip,
  onDeleteClip,
}: ClipTimelineStripProps) {
  const addInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [isOsDragOver, setIsOsDragOver] = useState(false);

  const activeIdx = Math.max(
    0,
    clips.findIndex((c) => c.id === activeClipId),
  );
  const selectedClip = clips[activeIdx] || clips[0] || null;
  const canMoveLeft = clips.length > 1 && activeIdx > 0;
  const canMoveRight = clips.length > 1 && activeIdx < clips.length - 1;
  const canDelete = clips.length > 1 && Boolean(selectedClip);

  return (
    <div
      aria-label="Video clips timeline"
      onDragOver={(e) => {
        if (dragIndex === null && e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setIsOsDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.target === e.currentTarget) setIsOsDragOver(false);
      }}
      onDrop={(e) => {
        if (dragIndex === null && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          setIsOsDragOver(false);
          onAddClips(Array.from(e.dataTransfer.files));
        }
      }}
      className={`shrink-0 border-t px-2 py-1.5 backdrop-blur-md transition-colors sm:px-3 ${
        isOsDragOver
          ? 'border-[#7C3AED] bg-[#7C3AED]/10 ring-1 ring-inset ring-[#7C3AED]/60'
          : 'border-[var(--border-divider)] bg-[var(--surface)]/95'
      }`}
    >
      <input
        ref={addInputRef}
        type="file"
        multiple
        accept="video/*,.mp4,.mov,.webm,.mkv"
        className="sr-only"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) onAddClips(files);
          e.target.value = '';
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="video/*,.mp4,.mov,.webm,.mkv"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && selectedClip) onReplaceClip(selectedClip.id, f);
          e.target.value = '';
        }}
      />

      <div className="mx-auto flex max-w-5xl items-center gap-2">
        {/* Scrollable filmstrip of video clips + Add (+) button */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {clips.map((clip, idx) => {
            const isSelected = clip.id === (selectedClip?.id ?? null);
            const isDropTarget = dropTargetIndex === idx && dragIndex !== null && dragIndex !== idx;
            const durLabel =
              clip.durationSec > 0 ? formatTimestamp(clip.durationSec) : '0:00';

            return (
              <button
                key={clip.id}
                type="button"
                draggable={clips.length > 1}
                onDragStart={(e) => {
                  setDragIndex(idx);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(idx));
                }}
                onDragOver={(e) => {
                  if (dragIndex === null || dragIndex === idx) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setDropTargetIndex(idx);
                }}
                onDragLeave={() => {
                  if (dropTargetIndex === idx) setDropTargetIndex(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = dragIndex ?? Number(e.dataTransfer.getData('text/plain'));
                  if (Number.isInteger(from) && from !== idx) {
                    onMoveClip(from, idx);
                  }
                  setDragIndex(null);
                  setDropTargetIndex(null);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDropTargetIndex(null);
                }}
                onClick={() => onSelectClip(clip.id)}
                title={`${idx + 1}. ${clip.fileName} (${durLabel}) — Drag to reorder`}
                className={`group relative h-11 w-[74px] shrink-0 overflow-hidden rounded-lg bg-[#0F121A] text-left transition-all duration-150 ease-out cursor-pointer sm:w-[82px] ${
                  isSelected
                    ? 'ring-2 ring-[#7C3AED] shadow-[0_4px_14px_-4px_rgba(124,58,237,0.55),0_0_0_1px_rgba(255,255,255,0.65)_inset]'
                    : 'ring-1 ring-[var(--border-divider)] opacity-85 hover:-translate-y-0.5 hover:opacity-100'
                } ${isDropTarget ? 'scale-105 ring-2 ring-[#06B6D4]' : ''} ${
                  dragIndex === idx ? 'opacity-45' : ''
                }`}
              >
                {clip.thumbnailDataUrl ? (
                  <img
                    src={clip.thumbnailDataUrl}
                    alt=""
                    draggable={false}
                    className="h-full w-full object-cover select-none"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[#151926] text-white/40">
                    <Film className="h-4 w-4" aria-hidden="true" />
                  </div>
                )}

                {/* Subtle bottom gradient for readable index + duration */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-black/80 to-transparent"
                />
                <span className="pointer-events-none absolute left-1 top-1 flex h-3.5 min-w-[14px] items-center justify-center rounded bg-black/65 px-1 font-mono text-[8.5px] font-bold leading-none text-white">
                  {idx + 1}
                </span>
                <span className="pointer-events-none absolute bottom-0.5 right-1 font-mono text-[8.5px] font-semibold tabular-nums text-white drop-shadow-sm">
                  {durLabel}
                </span>
              </button>
            );
          })}

          {/* Add Clip (+) Button */}
          <button
            type="button"
            onClick={() => addInputRef.current?.click()}
            aria-label="Add video clip"
            title="Add more clips"
            className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg border border-dashed border-[#7C3AED]/60 bg-[#7C3AED]/[0.06] text-[#7C3AED] transition hover:border-[#7C3AED] hover:bg-[#7C3AED]/[0.14] cursor-pointer dark:text-[#A78BFA]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
            <span className="text-[8px] font-bold leading-none">Add</span>
          </button>
        </div>

        {/* Compact reorder / replace / remove icons for selected clip */}
        <div className="flex shrink-0 items-center gap-1 border-l border-[var(--border-divider)] pl-2">
          {clips.length > 1 && (
            <>
              <button
                type="button"
                disabled={!canMoveLeft}
                onClick={() => onMoveClip(activeIdx, activeIdx - 1)}
                aria-label="Move clip left"
                title="Move left"
                className="neo-btn inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--fg-muted)] disabled:opacity-30 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!canMoveRight}
                onClick={() => onMoveClip(activeIdx, activeIdx + 1)}
                aria-label="Move clip right"
                title="Move right"
                className="neo-btn inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--fg-muted)] disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            disabled={!selectedClip}
            onClick={() => replaceInputRef.current?.click()}
            aria-label="Replace selected clip"
            title="Replace clip"
            className="neo-btn inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--fg-muted)] disabled:opacity-30 cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
          </button>
          {clips.length > 1 && (
            <button
              type="button"
              disabled={!canDelete}
              onClick={() => {
                if (selectedClip) onDeleteClip(selectedClip.id);
              }}
              aria-label="Remove selected clip"
              title="Remove clip"
              className="neo-btn inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:text-red-500 disabled:opacity-30 cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
          {totalDurationSec > 0 && clips.length > 1 && (
            <span className="hidden pl-1 font-mono text-[9.5px] font-semibold tabular-nums text-[var(--fg-subtle)] sm:inline">
              {clips.length} · {formatTimestamp(totalDurationSec)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
