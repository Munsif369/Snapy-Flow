import { useRef, useState } from 'react';
import { Download, Copy, Check, Film, FileText, Loader2, X, AlertCircle, Camera, Layers } from 'lucide-react';
import type { CaptionProject, ExportQuality, VideoEditConfig } from '../types/captions';
import {
  estimateVideoExportBytes,
  formatFileSizeShort,
  getOutputDimensions,
  VIDEO_QUALITY_OPTIONS,
} from '../lib/editDefaults';
import {
  buildSrtContent,
  buildTxtContent,
  buildVttContent,
  downloadTextFile,
  exportBurnedInVideo,
  slugifyTitle,
  type ExportClipSource,
} from '../lib/exporters';

interface ExportPanelProps {
  project: CaptionProject;
  mediaUrl: string | null;
  clips?: ExportClipSource[];
  edit?: VideoEditConfig;
  sourceWidth?: number;
  sourceHeight?: number;
  durationSec?: number;
  musicUrl?: string | null;
  onChangeEdit?: (next: VideoEditConfig) => void;
  onCaptureCover?: () => void;
  onStartBackgroundExport?: () => void;
  onStartBackgroundSeparateExport?: () => void;
}

export function ExportPanel({
  project,
  mediaUrl,
  clips,
  edit,
  sourceWidth,
  sourceHeight,
  durationSec = 0,
  musicUrl,
  onChangeEdit,
  onCaptureCover,
  onStartBackgroundExport,
  onStartBackgroundSeparateExport,
}: ExportPanelProps) {
  const [copied, setCopied] = useState(false);
  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [exportStatusLabel, setExportStatusLabel] = useState('');
  const [exportPct, setExportPct] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const baseName = slugifyTitle(project.title);
  const activeEdit = edit || project.edit;
  const selectedQuality: ExportQuality =
    activeEdit?.exportQuality || (activeEdit?.upscaleExport ? '1080p' : 'original');

  const fallbackRatio = project.aspectRatio && project.aspectRatio > 0 ? project.aspectRatio : 16 / 9;
  const refW = sourceWidth && sourceWidth > 0 ? sourceWidth : fallbackRatio >= 1 ? 1280 : Math.round(1280 * fallbackRatio);
  const refH = sourceHeight && sourceHeight > 0 ? sourceHeight : fallbackRatio >= 1 ? Math.round(1280 / fallbackRatio) : 1280;
  const resolvedDims = getOutputDimensions(
    refW,
    refH,
    activeEdit?.aspectRatio || 'original',
    selectedQuality,
  );
  const effectiveDur = durationSec || project.durationSec || 0;
  const estSizeLabel = effectiveDur > 0 ? formatFileSizeShort(estimateVideoExportBytes(effectiveDur, selectedQuality)) : '';

  const handleSelectQuality = (q: ExportQuality) => {
    if (!onChangeEdit || !activeEdit) return;
    onChangeEdit({
      ...activeEdit,
      exportQuality: q,
      upscaleExport: q !== 'original',
    });
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(buildTxtContent(project.segments)).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleExportVideo = async () => {
    if (!mediaUrl || project.mediaKind !== 'video') return;
    if (onStartBackgroundExport) {
      onStartBackgroundExport();
      return;
    }
    setExportError(null);
    setIsExportingVideo(true);
    setExportStatusLabel(`Exporting ${resolvedDims.width}×${resolvedDims.height}…`);
    setExportPct(0);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const { blob, ext } = await exportBurnedInVideo({
        mediaUrl,
        clips,
        segments: project.segments,
        style: project.style,
        edit: activeEdit,
        musicUrl,
        fileName: project.fileName,
        onProgress: setExportPct,
        signal: controller.signal,
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const qLabel = selectedQuality === 'original' ? 'snapyflow' : `snapyflow-${selectedQuality}`;
      a.download = `${baseName}-${qLabel}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      if (err instanceof Error && err.message !== 'Export cancelled.') {
        setExportError(err.message);
      }
    } finally {
      setIsExportingVideo(false);
      setExportStatusLabel('');
      abortRef.current = null;
    }
  };

  const handleExportSeparately = async () => {
    if (!clips || clips.length < 2 || project.mediaKind !== 'video') return;
    if (onStartBackgroundSeparateExport) {
      onStartBackgroundSeparateExport();
      return;
    }
    setExportError(null);
    setIsExportingVideo(true);
    setExportPct(0);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let globalCursor = 0;
      const total = clips.length;
      for (let i = 0; i < total; i++) {
        if (controller.signal.aborted) throw new Error('Export cancelled.');
        const spec = clips[i];
        const span = Math.max(0.1, (spec.trimEndSec && spec.trimEndSec > (spec.trimStartSec || 0) ? spec.trimEndSec : spec.durationSec || 0) - (spec.trimStartSec || 0));
        const clipStart = globalCursor;
        const clipEnd = globalCursor + span;

        // Slice global captions belonging to this clip and shift back to 0..span
        const clipSegments =
          span > 0.1
            ? project.segments
                .filter((s) => s.end > clipStart + 0.05 && s.start < clipEnd - 0.05)
                .map((s) => ({
                  ...s,
                  start: Math.max(0, s.start - clipStart),
                  end: Math.max(0.1, Math.min(span, s.end - clipStart)),
                  words: s.words.map((w) => ({
                    ...w,
                    start: Math.max(0, w.start - clipStart),
                    end: Math.max(0.05, Math.min(span, w.end - clipStart)),
                  })),
                }))
            : [];

        setExportStatusLabel(`Exporting clip ${i + 1} of ${total}…`);
        const { blob, ext } = await exportBurnedInVideo({
          mediaUrl: spec.url,
          segments: clipSegments,
          style: project.style,
          edit: activeEdit
            ? {
                ...activeEdit,
                trimStartSec: spec.trimStartSec || 0,
                trimEndSec: spec.trimEndSec || 0,
                cutRanges: [],
              }
            : undefined,
          musicUrl,
          fileName: `${baseName}-clip-${i + 1}`,
          onProgress: (p) => {
            setExportPct(Math.min(99, Math.round(((i + p / 100) / total) * 100)));
          },
          signal: controller.signal,
        });

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const qLabel = selectedQuality === 'original' ? `clip-${i + 1}` : `clip-${i + 1}-${selectedQuality}`;
        a.download = `${baseName}-${qLabel}.${ext}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1800);
        globalCursor = clipEnd;

        if (i < total - 1) {
          await new Promise((res) => setTimeout(res, 380));
        }
      }
      setExportPct(100);
    } catch (err) {
      if (err instanceof Error && err.message !== 'Export cancelled.') {
        setExportError(err.message);
      }
    } finally {
      setIsExportingVideo(false);
      setExportStatusLabel('');
      abortRef.current = null;
    }
  };

  const handleDownloadCover = () => {
    if (!project.thumbnailDataUrl) {
      onCaptureCover?.();
      return;
    }
    const a = document.createElement('a');
    a.href = project.thumbnailDataUrl;
    a.download = `${baseName}-cover.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="space-y-3">
      <div className="neo-inset space-y-2.5 rounded-2xl p-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 font-display text-xs font-bold text-[var(--fg)]">
            <Film className="h-3.5 w-3.5 text-[#06B6D4]" aria-hidden="true" />
            Quality
          </h3>
          {mediaUrl && project.mediaKind === 'video' && (
            <span className="font-mono text-[10px] tabular-nums text-[var(--fg-muted)]">
              {resolvedDims.width}×{resolvedDims.height}
              {estSizeLabel ? ` · ${estSizeLabel}` : ''}
            </span>
          )}
        </div>

        {mediaUrl && project.mediaKind === 'video' && onChangeEdit && (
          <div className="grid grid-cols-4 gap-1">
            {VIDEO_QUALITY_OPTIONS.map((opt) => {
              const active = selectedQuality === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectQuality(opt.id)}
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
        )}

        {exportError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-500/10 p-2 text-[11px] text-red-600 dark:text-red-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
            <span>{exportError}</span>
          </div>
        )}

        {isExportingVideo ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 font-medium text-[var(--fg)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#06B6D4]" />
                {exportStatusLabel || `Exporting ${resolvedDims.width}×${resolvedDims.height}…`}
              </span>
              <span className="font-mono tabular-nums font-semibold text-[var(--fg)]">{exportPct}%</span>
            </div>
            <div className="neo-inset-sm h-2 w-full overflow-hidden rounded-full">
              <div
                className="progress-shimmer h-full rounded-full transition-[width] duration-150 ease-out"
                style={{ width: `${Math.max(4, exportPct)}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="neo-btn inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10.5px] font-medium cursor-pointer"
            >
              <X className="h-3 w-3" />
              Cancel
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              disabled={!mediaUrl || project.mediaKind !== 'video'}
              onClick={handleExportVideo}
              className="snapy-gradient-btn flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {mediaUrl && project.mediaKind === 'video'
                ? clips && clips.length > 1
                  ? `Export All Merged (${clips.length})${estSizeLabel ? ` · ${estSizeLabel}` : ''}`
                  : `Export Video${estSizeLabel ? ` · ${estSizeLabel}` : ''}`
                : 'Attach Video to Export'}
            </button>

            {clips && clips.length > 1 && project.mediaKind === 'video' && (
              <button
                type="button"
                onClick={() => void handleExportSeparately()}
                className="neo-btn flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl px-3 text-[11px] font-semibold text-[var(--fg)] cursor-pointer"
              >
                <Layers className="h-3.5 w-3.5 text-[#7C3AED]" aria-hidden="true" />
                Export Separately ({clips.length} files)
              </button>
            )}

            {mediaUrl && project.mediaKind === 'video' && (
              <button
                type="button"
                onClick={handleDownloadCover}
                className="neo-btn flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl px-3 text-[11px] font-semibold cursor-pointer"
              >
                <Camera className="h-3 w-3 text-[#7C3AED]" aria-hidden="true" />
                {project.thumbnailDataUrl ? 'Save Cover (.jpg)' : 'Capture Cover'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Compact Subtitle Downloads */}
      <div className="space-y-2 border-t border-[var(--border-divider)] pt-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold text-[var(--fg)]">Subtitles</h3>
          <button
            type="button"
            disabled={project.segments.length === 0}
            onClick={handleCopy}
            className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[var(--fg-muted)] hover:text-[#7C3AED] disabled:opacity-40 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" aria-hidden="true" />
                Copy
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            disabled={project.segments.length === 0}
            onClick={() => downloadTextFile(`${baseName}.srt`, buildSrtContent(project.segments))}
            className="neo-btn flex min-h-[34px] items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
          >
            SRT
          </button>
          <button
            type="button"
            disabled={project.segments.length === 0}
            onClick={() =>
              downloadTextFile(`${baseName}.vtt`, buildVttContent(project.segments), 'text/vtt;charset=utf-8')
            }
            className="neo-btn flex min-h-[34px] items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
          >
            VTT
          </button>
          <button
            type="button"
            disabled={project.segments.length === 0}
            onClick={() => downloadTextFile(`${baseName}.txt`, buildTxtContent(project.segments))}
            className="neo-btn flex min-h-[34px] items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
          >
            <FileText className="h-3 w-3 text-[var(--fg-subtle)]" aria-hidden="true" />
            TXT
          </button>
          <button
            type="button"
            disabled={project.segments.length === 0}
            onClick={() =>
              downloadTextFile(
                `${baseName}.json`,
                JSON.stringify(
                  {
                    title: project.title,
                    language: project.language,
                    durationSec: project.durationSec,
                    style: project.style,
                    edit: activeEdit,
                    segments: project.segments,
                  },
                  null,
                  2,
                ),
                'application/json;charset=utf-8',
              )
            }
            className="neo-btn flex min-h-[34px] items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
          >
            JSON
          </button>
        </div>
      </div>
    </div>
  );
}
