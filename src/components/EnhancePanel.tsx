import { RotateCcw, SplitSquareHorizontal, Sparkles, Download, Loader2, X } from 'lucide-react';
import type { ExportQuality, VideoEditConfig } from '../types/captions';
import {
  buildFilterCss,
  ENHANCE_PRESETS,
  estimateImageExportBytes,
  estimateVideoExportBytes,
  formatFileSizeShort,
  getOutputDimensions,
  IMAGE_QUALITY_OPTIONS,
  VIDEO_QUALITY_OPTIONS,
  type EnhancePresetMeta,
} from '../lib/editDefaults';

interface EnhancePanelProps {
  edit: VideoEditConfig;
  mediaKind?: 'video' | 'image';
  sourceWidth?: number;
  sourceHeight?: number;
  durationSec?: number;
  imageFormat?: 'image/jpeg' | 'image/png';
  previewImage?: string;
  compareMode: boolean;
  isExporting?: boolean;
  exportPct?: number;
  onToggleCompare: () => void;
  onChange: (next: VideoEditConfig) => void;
  onExport?: () => void;
  onCancelExport?: () => void;
  hideExportButton?: boolean;
}

export function EnhancePanel({
  edit,
  mediaKind = 'video',
  sourceWidth,
  sourceHeight,
  durationSec = 0,
  imageFormat = 'image/jpeg',
  previewImage,
  compareMode,
  isExporting = false,
  exportPct = 0,
  onToggleCompare,
  onChange,
  onExport,
  onCancelExport,
  hideExportButton = false,
}: EnhancePanelProps) {
  const applyPreset = (p: EnhancePresetMeta) => {
    onChange({
      ...edit,
      enhancePreset: p.id,
      enhanceStrength: 100,
      sharpness: p.sharpness,
      clarity: p.clarity,
      denoise: p.denoise,
      lowLightBoost: p.lowLightBoost,
      vibrance: p.vibrance,
    });
  };

  const selectedQuality: ExportQuality =
    edit.exportQuality || (edit.upscaleExport ? '1080p' : 'original');
  const qualityOptions = mediaKind === 'image' ? IMAGE_QUALITY_OPTIONS : VIDEO_QUALITY_OPTIONS;
  const hasRealDims = Boolean(sourceWidth && sourceHeight && sourceWidth > 0 && sourceHeight > 0);
  const resolvedDims = hasRealDims
    ? getOutputDimensions(
        sourceWidth!,
        sourceHeight!,
        mediaKind === 'image' ? 'original' : edit.aspectRatio,
        selectedQuality,
      )
    : null;

  const estSizeLabel = (() => {
    if (mediaKind === 'image') {
      if (!resolvedDims) return '';
      return formatFileSizeShort(
        estimateImageExportBytes(resolvedDims.width, resolvedDims.height, imageFormat),
      );
    }
    if (durationSec > 0) {
      return formatFileSizeShort(estimateVideoExportBytes(durationSec, selectedQuality));
    }
    return '';
  })();

  const hasAnyEnhance =
    (edit.sharpness ?? 0) > 0 ||
    (edit.clarity ?? 0) > 0 ||
    (edit.denoise ?? 0) > 0 ||
    (edit.lowLightBoost ?? 0) > 0 ||
    (edit.vibrance ?? 0) > 0;

  return (
    <div className="space-y-3">
      {/* Compact Header: Compare & Reset */}
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--fg-muted)]">
          <Sparkles className="h-3.5 w-3.5 text-[#7C3AED]" />
          {mediaKind === 'image' ? 'Photo Enhancer' : 'Video Enhancer'}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!hasAnyEnhance}
            onClick={onToggleCompare}
            className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[10.5px] font-semibold cursor-pointer disabled:opacity-40 ${
              compareMode ? 'snapy-gradient-btn' : 'neo-btn text-[var(--fg-muted)]'
            }`}
          >
            <SplitSquareHorizontal className="h-3 w-3" />
            Compare
          </button>
          <button
            type="button"
            onClick={() => applyPreset(ENHANCE_PRESETS[0])}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:text-[#7C3AED] cursor-pointer"
            aria-label="Reset enhance"
            title="Reset"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Preset Strip ONLY (Off, Auto HD, Ultra Crisp, Low Light, Portrait, Vivid Pop) */}
      <div className="flex gap-1.5 overflow-x-auto pb-0.5">
        {ENHANCE_PRESETS.map((p) => {
          const active = (edit.enhancePreset || 'none') === p.id;
          const previewCss = buildFilterCss(
            {
              ...edit,
              enhancePreset: p.id,
              enhanceStrength: 100,
              sharpness: p.sharpness,
              clarity: p.clarity,
              denoise: p.denoise,
              lowLightBoost: p.lowLightBoost,
              vibrance: p.vibrance,
            },
            { skipSharpenUrl: true },
          );
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className={`flex w-[64px] shrink-0 flex-col items-center gap-1 rounded-xl p-1 transition-all cursor-pointer ${
                active
                  ? 'ring-2 ring-[#7C3AED] bg-[var(--accent-pill-bg)]'
                  : 'hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <div className="relative h-11 w-full overflow-hidden rounded-lg bg-[#111520]">
                {previewImage ? (
                  <img
                    src={previewImage}
                    alt={p.label}
                    className="h-full w-full object-cover"
                    style={{ filter: previewCss }}
                  />
                ) : (
                  <div
                    className="h-full w-full"
                    style={{ background: p.swatch, filter: previewCss }}
                  />
                )}
              </div>
              <span
                className={`max-w-full truncate text-[9.5px] leading-tight ${
                  active
                    ? 'font-bold text-[#7C3AED] dark:text-[#A78BFA]'
                    : 'font-medium text-[var(--fg-muted)]'
                }`}
              >
                {p.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Real Output Quality Picker + Small Resolution & File Size */}
      <div className="border-t border-[var(--border-divider)] pt-2.5">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-[10.5px] font-semibold text-[var(--fg)]">Quality</span>
          <span className="font-mono text-[10px] tabular-nums text-[var(--fg-muted)]">
            {resolvedDims ? `${resolvedDims.width}×${resolvedDims.height}` : ''}
            {resolvedDims && estSizeLabel ? ' · ' : ''}
            {estSizeLabel}
          </span>
        </div>
        <div
          className={`grid gap-1 ${
            qualityOptions.length === 5 ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          {qualityOptions.map((opt) => {
            const active = selectedQuality === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onChange({
                    ...edit,
                    exportQuality: opt.id,
                    upscaleExport: opt.id !== 'original',
                  })
                }
                className={`flex flex-col items-center justify-center rounded-xl py-1.5 px-1 text-center transition-all cursor-pointer ${
                  active ? 'snapy-gradient-btn' : 'neo-btn text-[var(--fg)]'
                }`}
              >
                <span className="text-[10.5px] font-bold leading-tight">{opt.label}</span>
                <span
                  className={`text-[9px] leading-tight ${
                    active ? 'text-white/85' : 'text-[var(--fg-subtle)]'
                  }`}
                >
                  {opt.hint}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Direct Video Enhance & Export Button (when onExport provided and not pinned externally) */}
      {onExport && !hideExportButton && (
        isExporting ? (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 font-medium text-[var(--fg)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7C3AED]" />
                Enhancing {selectedQuality === 'original' ? 'video' : selectedQuality}…
              </span>
              <span className="font-mono tabular-nums font-semibold text-[var(--fg)]">
                {exportPct}%
              </span>
            </div>
            <div className="neo-inset-sm h-1.5 w-full overflow-hidden rounded-full">
              <div
                className="snapy-gradient-fill h-full rounded-full transition-all duration-200"
                style={{ width: `${exportPct}%` }}
              />
            </div>
            {onCancelExport && (
              <button
                type="button"
                onClick={onCancelExport}
                className="neo-btn inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10.5px] font-medium cursor-pointer"
              >
                <X className="h-3 w-3" />
                Cancel
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={onExport}
            className="snapy-gradient-btn flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Generate &amp; Save
            {estSizeLabel ? ` · ${estSizeLabel}` : ''}
          </button>
        )
      )}
    </div>
  );
}
