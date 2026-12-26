import { Eraser, Eye, RotateCcw, Undo2 } from 'lucide-react';
import type { VideoEditConfig, WatermarkStroke } from '../types/captions';

interface WatermarkPanelProps {
  edit: VideoEditConfig;
  compareMode: boolean;
  onToggleCompare: () => void;
  onChange: (next: VideoEditConfig) => void;
  onRemoveWatermark?: () => void;
  hideActionButton?: boolean;
}

/**
 * Minimal Wondershare-style Watermark Remover panel:
 * ONLY circular brush size slider (with live circle indicator), Undo / Clear,
 * and Original compare toggle — zero clutter.
 */
export function WatermarkPanel({
  edit,
  compareMode,
  onToggleCompare,
  onChange,
  onRemoveWatermark,
  hideActionButton = false,
}: WatermarkPanelProps) {
  const strokes: WatermarkStroke[] = edit.watermarkStrokes || [];
  const brushSize = edit.watermarkBrushSize ?? 7;
  const dotPx = Math.max(10, Math.min(34, Math.round(brushSize * 1.45)));

  return (
    <div className="space-y-3.5">
      {/* Simple instruction + icon-only Undo / Clear / Compare */}
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--fg)]">
          <Eraser className="h-3.5 w-3.5 text-[#7C3AED]" />
          Brush over watermark
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={strokes.length === 0}
            onClick={onToggleCompare}
            aria-label="Compare original"
            title="Show original"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-35 cursor-pointer ${
              compareMode ? 'snapy-gradient-btn' : 'neo-btn text-[var(--fg-muted)]'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={strokes.length === 0}
            onClick={() =>
              onChange({ ...edit, watermarkStrokes: strokes.slice(0, -1) })
            }
            aria-label="Undo last stroke"
            title="Undo"
            className="neo-btn inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--fg-muted)] disabled:opacity-35 cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={strokes.length === 0}
            onClick={() => onChange({ ...edit, watermarkStrokes: [], watermarkRegions: [] })}
            aria-label="Clear selection"
            title="Clear"
            className="neo-btn inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:text-red-500 disabled:opacity-35 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Circular Brush Size Slider with live circle dot preview */}
      <div className="neo-inset-sm flex items-center gap-3 rounded-2xl px-3 py-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center">
          <span
            aria-hidden="true"
            className="rounded-full border-2 border-[#7C3AED] bg-[#7C3AED]/25 transition-all duration-100"
            style={{ width: dotPx, height: dotPx }}
          />
        </div>
        <div className="flex flex-1 flex-col gap-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[var(--fg)]">Circle size</span>
            <span className="font-mono tabular-nums text-[var(--fg-muted)]">{brushSize}%</span>
          </div>
          <input
            type="range"
            min={2}
            max={24}
            step={1}
            value={brushSize}
            aria-label="Circular brush size"
            onChange={(e) =>
              onChange({ ...edit, watermarkBrushSize: Number(e.target.value) })
            }
            className="snapy-range w-full cursor-pointer"
          />
        </div>
      </div>

      {!hideActionButton && onRemoveWatermark && (
        <button
          type="button"
          disabled={strokes.length === 0}
          onClick={onRemoveWatermark}
          className="snapy-gradient-btn flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl px-5 text-xs font-semibold disabled:opacity-45 cursor-pointer"
        >
          <Eraser className="h-3.5 w-3.5" />
          Remove Watermark
        </button>
      )}
    </div>
  );
}
