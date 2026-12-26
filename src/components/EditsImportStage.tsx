import { useState } from 'react';
import { AlertCircle, Eraser, Wand2, Subtitles, Upload } from 'lucide-react';

interface EditsImportStageProps {
  preferredTool?: 'enhance' | 'captions' | 'watermark';
  errorMessage: string | null;
  onSelectMedia: (files: File[], target: 'enhance' | 'captions' | 'watermark') => void;
  onDismissError: () => void;
}

export function EditsImportStage({
  preferredTool,
  errorMessage,
  onSelectMedia,
  onDismissError,
}: EditsImportStageProps) {
  const [dragTarget, setDragTarget] = useState<'stage' | 'enhance' | 'captions' | 'watermark' | null>(null);

  const handleFilesDrop = (
    e: React.DragEvent,
    target: 'enhance' | 'captions' | 'watermark',
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDragTarget(null);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) onSelectMedia(files, target);
  };

  const makeCardDragProps = (target: 'enhance' | 'captions' | 'watermark') => ({
    onDragOver: (e: React.DragEvent) => {
      if (e.dataTransfer.types.includes('Files')) {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
        setDragTarget(target);
      }
    },
    onDragLeave: (e: React.DragEvent) => {
      e.stopPropagation();
      if (dragTarget === target) setDragTarget(null);
    },
    onDrop: (e: React.DragEvent) => handleFilesDrop(e, target),
  });

  const fallbackTarget: 'enhance' | 'captions' | 'watermark' = preferredTool || 'captions';

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          if (!dragTarget) setDragTarget('stage');
        }
      }}
      onDragLeave={(e) => {
        if (e.target === e.currentTarget) setDragTarget(null);
      }}
      onDrop={(e) => handleFilesDrop(e, fallbackTarget)}
      className={`animate-panel-in mx-auto flex w-full max-w-[980px] flex-col gap-5 rounded-3xl px-4 py-8 transition-all sm:px-6 lg:py-14 ${
        dragTarget === 'stage' ? 'ring-2 ring-dashed ring-[#7C3AED] bg-[#7C3AED]/[0.03]' : ''
      }`}
    >
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            className="text-xs font-semibold underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--fg)] sm:text-3xl">
          Pick a tool to start
        </h1>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          Import one or multiple files at once, or drag &amp; drop — everything saves automatically on your device.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {/* Video & Image Enhancer */}
        <label
          {...makeCardDragProps('enhance')}
          className={`group neo-card animate-stagger-1 flex cursor-pointer flex-col items-center rounded-3xl px-5 py-9 text-center transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_14px_34px_-10px_rgba(124,58,237,0.18)] ${
            dragTarget === 'enhance'
              ? 'scale-[1.01] ring-2 ring-dashed ring-[#7C3AED] bg-[#7C3AED]/[0.06]'
              : preferredTool === 'enhance'
                ? 'ring-2 ring-[#7C3AED]'
                : ''
          }`}
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-pill-bg)] text-[#7C3AED] transition-transform duration-200 group-hover:scale-105">
            <Wand2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-[var(--fg)]">
            Video &amp; Image Enhancer
          </h2>
          <p className="mt-1 max-w-[230px] text-xs text-[var(--fg-muted)]">
            HD sharpen, clarity, low light boost, denoise &amp; Before/After compare.
          </p>
          <span className="snapy-gradient-btn mt-6 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold">
            <Upload className="h-4 w-4" aria-hidden="true" />
            {dragTarget === 'enhance' ? 'Drop files here' : 'Import Videos or Photos'}
          </span>
          <input
            type="file"
            multiple
            accept="video/*,image/*,.mp4,.mov,.webm,.mkv,.jpg,.jpeg,.png,.webp"
            className="sr-only"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              if (files.length > 0) onSelectMedia(files, 'enhance');
              e.target.value = '';
            }}
          />
        </label>

        {/* Caption Generator */}
        <label
          {...makeCardDragProps('captions')}
          className={`group neo-card animate-stagger-2 flex cursor-pointer flex-col items-center rounded-3xl px-5 py-9 text-center transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_14px_34px_-10px_rgba(6,182,212,0.18)] ${
            dragTarget === 'captions'
              ? 'scale-[1.01] ring-2 ring-dashed ring-[#06B6D4] bg-[#06B6D4]/[0.06]'
              : preferredTool === 'captions'
                ? 'ring-2 ring-[#06B6D4]'
                : ''
          }`}
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-pill-bg)] text-[#06B6D4] transition-transform duration-200 group-hover:scale-105">
            <Subtitles className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-[var(--fg)]">
            Caption Generator
          </h2>
          <p className="mt-1 max-w-[230px] text-xs text-[var(--fg-muted)]">
            Fast synced captions in 55+ languages &amp; Hinglish with animated styles.
          </p>
          <span className="snapy-gradient-btn mt-6 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold">
            <Upload className="h-4 w-4" aria-hidden="true" />
            {dragTarget === 'captions' ? 'Drop files here' : 'Import Videos or Audio'}
          </span>
          <input
            type="file"
            multiple
            accept="video/*,audio/*,.mp4,.mov,.webm,.mkv,.avi,.mp3,.wav,.m4a,.ogg,.flac"
            className="sr-only"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              if (files.length > 0) onSelectMedia(files, 'captions');
              e.target.value = '';
            }}
          />
        </label>

        {/* Watermark Remover */}
        <label
          {...makeCardDragProps('watermark')}
          className={`group neo-card animate-stagger-3 flex cursor-pointer flex-col items-center rounded-3xl px-5 py-9 text-center transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_14px_34px_-10px_rgba(236,72,153,0.18)] ${
            dragTarget === 'watermark'
              ? 'scale-[1.01] ring-2 ring-dashed ring-[#EC4899] bg-[#EC4899]/[0.06]'
              : preferredTool === 'watermark'
                ? 'ring-2 ring-[#EC4899]'
                : ''
          }`}
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-pill-bg)] text-[#EC4899] transition-transform duration-200 group-hover:scale-105">
            <Eraser className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-[var(--fg)]">
            Watermark Remover
          </h2>
          <p className="mt-1 max-w-[230px] text-xs text-[var(--fg-muted)]">
            Circular brush selection with crisp pixel restoration to remove logos cleanly.
          </p>
          <span className="snapy-gradient-btn mt-6 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold">
            <Upload className="h-4 w-4" aria-hidden="true" />
            {dragTarget === 'watermark' ? 'Drop files here' : 'Import Videos or Photos'}
          </span>
          <input
            type="file"
            multiple
            accept="video/*,image/*,.mp4,.mov,.webm,.mkv,.jpg,.jpeg,.png,.webp"
            className="sr-only"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              if (files.length > 0) onSelectMedia(files, 'watermark');
              e.target.value = '';
            }}
          />
        </label>
      </div>
    </div>
  );
}
