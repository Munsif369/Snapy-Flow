import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Subtitles,
  Smartphone,
  Music,
  Upload,
  Camera,
  Eraser,
} from 'lucide-react';
import type { CaptionSegment, CaptionStyle, VideoEditConfig } from '../types/captions';
import { FONT_FAMILY_CSS, hexToRgba } from '../lib/presets';
import { formatTimestamp } from '../lib/audioExtractor';
import {
  buildFilterCss,
  buildSharpenKernelMatrix,
  computeFadeOpacity,
  DEFAULT_VIDEO_EDIT_CONFIG,
  findCutRangeAt,
  getEffectiveEnhance,
  getMotionTransform,
} from '../lib/editDefaults';
import { applyWatermarkRemovalToCanvas } from '../lib/watermarkRemover';
import { KineticWord } from './CaptionMotion';
import { WatermarkOverlay } from './WatermarkOverlay';
import type { WatermarkStroke } from '../types/captions';

interface VideoStageProps {
  mediaUrl: string | null;
  mediaKind: 'video' | 'audio';
  title: string;
  mediaRef: RefObject<HTMLVideoElement | HTMLAudioElement | null>;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isMuted: boolean;
  playbackRate: number;
  activeSegment: CaptionSegment | null;
  style: CaptionStyle;
  edit?: VideoEditConfig;
  sourceAspectRatio?: number;
  compareEnhance?: boolean;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onToggleMute: () => void;
  onChangeSpeed: (rate: number) => void;
  onAttachMedia: (file: File) => void;
  onTimeUpdate: (time: number) => void;
  onDurationChange: (dur: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  onMediaDimensions?: (dims: { width: number; height: number }) => void;
  onCaptureCover?: () => void;
  onBackdropClick?: () => void;
  fullStage?: boolean;
  showWatermarkEditor?: boolean;
  compareWatermark?: boolean;
  onChangeWatermarkStrokes?: (next: WatermarkStroke[]) => void;
  onToggleWatermark?: () => void;
  onEnded?: () => void;
  onMediaLoaded?: (video: HTMLVideoElement) => void;
}

const ASPECT_CLASS_MAP: Record<VideoEditConfig['aspectRatio'], string> = {
  original: 'max-h-full max-w-full aspect-video w-full',
  '9:16': 'aspect-[9/16] h-full w-auto max-w-full',
  '4:5': 'aspect-[4/5] h-full w-auto max-w-full',
  '1:1': 'aspect-square h-full w-auto max-w-full',
  '16:9': 'max-h-full max-w-full aspect-video w-full',
};

export function VideoStage({
  mediaUrl,
  mediaKind,
  title,
  mediaRef,
  currentTime,
  duration,
  isPlaying,
  isMuted,
  playbackRate,
  activeSegment,
  style,
  edit = DEFAULT_VIDEO_EDIT_CONFIG,
  sourceAspectRatio,
  compareEnhance = false,
  onTogglePlay,
  onSeek,
  onToggleMute,
  onChangeSpeed,
  onAttachMedia,
  onTimeUpdate,
  onDurationChange,
  onPlayStateChange,
  onMediaDimensions,
  onCaptureCover,
  onBackdropClick,
  fullStage = false,
  showWatermarkEditor = false,
  compareWatermark = false,
  onChangeWatermarkStrokes,
  onToggleWatermark,
  onEnded,
  onMediaLoaded,
}: VideoStageProps) {
  const [showCaptions, setShowCaptions] = useState(true);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [splitPct, setSplitPct] = useState(50);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const beforeVideoRef = useRef<HTMLVideoElement | null>(null);
  const wmCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const wmRegions = edit.watermarkRegions || [];
  const wmStrokes = edit.watermarkStrokes || [];
  const wmBrushSize = edit.watermarkBrushSize ?? 7;
  const hasAnyWm = wmStrokes.length > 0 || wmRegions.length > 0;
  const shouldRenderLiveWm = mediaKind === 'video' && hasAnyWm && !compareWatermark && !compareEnhance;

  // Live crisp pixel-inpainted Watermark Removal preview synchronized to video frame
  useEffect(() => {
    const canvas = wmCanvasRef.current;
    if (!shouldRenderLiveWm || !canvas) {
      if (canvas) {
        const c = canvas.getContext('2d');
        c?.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    let rafId = 0;
    let rvfcId = 0;
    let lastDrawTs = 0;
    let disposed = false;

    const renderWmFrame = (now: number) => {
      if (disposed) return;
      const video = mediaRef.current as HTMLVideoElement | null;
      if (video && video.videoWidth > 0 && video.videoHeight > 0 && video.readyState >= 2) {
        const targetW = Math.min(720, video.videoWidth);
        const scale = targetW / video.videoWidth;
        const targetH = Math.max(2, Math.round(video.videoHeight * scale));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx && (now - lastDrawTs > 30 || !isPlaying)) {
          lastDrawTs = now;
          ctx.clearRect(0, 0, targetW, targetH);
          ctx.drawImage(video, 0, 0, targetW, targetH);
          applyWatermarkRemovalToCanvas(
            ctx,
            targetW,
            targetH,
            0,
            0,
            targetW,
            targetH,
            wmRegions,
            'inpaint',
            85,
            wmStrokes,
          );
        }
      }
      if (isPlaying && !disposed) {
        const v = mediaRef.current as (HTMLVideoElement & {
          requestVideoFrameCallback?: (cb: (ts: number) => void) => number;
        }) | null;
        if (typeof v?.requestVideoFrameCallback === 'function') {
          rvfcId = v.requestVideoFrameCallback((ts) => renderWmFrame(ts));
        } else {
          rafId = requestAnimationFrame(renderWmFrame);
        }
      }
    };

    rafId = requestAnimationFrame(renderWmFrame);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      const v = mediaRef.current as (HTMLVideoElement & {
        cancelVideoFrameCallback?: (h: number) => void;
      }) | null;
      if (rvfcId && typeof v?.cancelVideoFrameCallback === 'function') {
        try {
          v.cancelVideoFrameCallback(rvfcId);
        } catch {
          // ignore
        }
      }
    };
  }, [shouldRenderLiveWm, mediaRef, isPlaying, currentTime, wmRegions, wmStrokes]);

  // Keep native media element synced with Audio & Speed edit controls
  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;
    el.muted = isMuted || edit.mutedOriginal;
    el.volume = Math.max(0, Math.min(1, edit.originalVolume));
    const effectiveRate = edit.speed && edit.speed > 0 ? edit.speed : playbackRate;
    if (Math.abs(el.playbackRate - effectiveRate) > 0.01) {
      el.playbackRate = effectiveRate;
    }
  }, [mediaRef, isMuted, edit.mutedOriginal, edit.originalVolume, edit.speed, playbackRate, mediaUrl]);

  // Keep optional Before/After comparison video synced cleanly
  useEffect(() => {
    const main = mediaRef.current;
    const before = beforeVideoRef.current;
    if (!compareEnhance || !main || !before) return;
    before.playbackRate = main.playbackRate || 1;
    if (Math.abs(before.currentTime - main.currentTime) > 0.12) {
      before.currentTime = main.currentTime;
    }
    if (isPlaying) {
      before.play().catch(() => {});
    } else {
      before.pause();
    }
  }, [compareEnhance, isPlaying, currentTime, mediaRef]);

  const effectiveDuration = Math.max(0.5, duration || 1);
  const trimStart = Math.max(0, edit.trimStartSec || 0);
  const trimEnd = edit.trimEndSec > trimStart ? Math.min(effectiveDuration, edit.trimEndSec) : effectiveDuration;
  const clipLen = Math.max(0.2, trimEnd - trimStart);
  const progress = Math.max(0, Math.min(1, (currentTime - trimStart) / clipLen));

  const enh = getEffectiveEnhance(edit);
  const sharpenId = 'snapy-sharpen-filter';
  const sharpenMatrix = buildSharpenKernelMatrix(enh.sharpness);
  const filterCss = buildFilterCss(edit, { sharpenFilterId: enh.sharpness > 4 ? sharpenId : undefined });
  const motion = getMotionTransform(edit.motion, progress, currentTime);
  const scaleX = (edit.flipH ? -1 : 1) * motion.scale;
  const scaleY = (edit.flipV ? -1 : 1) * motion.scale;
  const videoTransform = `translate(${motion.translateX.toFixed(2)}%, ${motion.translateY.toFixed(2)}%) rotate(${edit.rotation}deg) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
  const fadeOpacity = computeFadeOpacity(currentTime, trimStart, trimEnd, edit.fadeInSec, edit.fadeOutSec);
  const inCutRange = Boolean(findCutRangeAt(edit, currentTime));

  const activeOverlays = edit.overlays.filter((ov) => {
    const startOk = currentTime >= (ov.startSec || 0) - 0.05;
    const endOk = ov.endSec <= 0 || currentTime <= ov.endSec + 0.05;
    return startOk && endOk;
  });

  const frameClass =
    edit.aspectRatio === 'original' && sourceAspectRatio && sourceAspectRatio > 0
      ? sourceAspectRatio < 1
        ? 'h-full w-auto max-w-full'
        : 'max-h-full max-w-full w-auto'
      : ASPECT_CLASS_MAP[edit.aspectRatio] || 'max-h-full max-w-full aspect-video w-full';

  const frameStyle =
    edit.aspectRatio === 'original' && sourceAspectRatio && sourceAspectRatio > 0
      ? { aspectRatio: `${sourceAspectRatio}` }
      : undefined;

  const renderedWords = activeSegment
    ? activeSegment.words && activeSegment.words.length > 0
      ? activeSegment.words
      : activeSegment.text.split(/\s+/).filter(Boolean).map((w) => ({
          word: w,
          start: activeSegment.start,
          end: activeSegment.end,
        }))
    : [];

  return (
    <div className={`flex flex-col ${fullStage ? 'h-full min-h-0 gap-1.5' : 'gap-2'}`}>
      {/* Hidden GPU SVG Unsharp Mask Kernel for real-time 60fps video sharpening */}
      <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
        <defs>
          <filter id={sharpenId}>
            <feConvolveMatrix order="3" kernelMatrix={sharpenMatrix} preserveAlpha="true" />
          </filter>
        </defs>
      </svg>

      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) onBackdropClick?.();
        }}
        className={`flex w-full items-center justify-center overflow-hidden bg-[#080A10] ${
          fullStage
            ? 'flex-1 min-h-0 rounded-none sm:rounded-2xl'
            : 'neo-card h-[32dvh] rounded-2xl p-1 sm:h-[38dvh] lg:h-[42dvh] xl:h-[58vh]'
        }`}
      >
        <div
          className={`relative isolate flex items-center justify-center overflow-hidden bg-black ${
            fullStage ? 'rounded-none sm:rounded-xl' : 'rounded-xl'
          } ${frameClass}`}
          style={frameStyle}
        >
          {mediaUrl && mediaKind === 'video' ? (
            <>
              <video
                ref={mediaRef as RefObject<HTMLVideoElement>}
                src={mediaUrl}
                preload="auto"
                playsInline
                muted={isMuted || edit.mutedOriginal}
                onTimeUpdate={(e) => onTimeUpdate(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => {
                  onDurationChange(e.currentTarget.duration || 0);
                  if (e.currentTarget.videoWidth > 0 && e.currentTarget.videoHeight > 0) {
                    onMediaDimensions?.({
                      width: e.currentTarget.videoWidth,
                      height: e.currentTarget.videoHeight,
                    });
                  }
                  onMediaLoaded?.(e.currentTarget);
                }}
                onPlay={() => onPlayStateChange(true)}
                onPause={() => onPlayStateChange(false)}
                onEnded={() => {
                  if (onEnded) onEnded();
                  else onPlayStateChange(false);
                }}
                className={`h-full w-full will-change-transform ${
                  edit.fitMode === 'cover' ? 'object-cover' : 'object-contain'
                }`}
                style={{
                  filter: filterCss === 'none' ? undefined : filterCss,
                  transform: videoTransform,
                }}
              />

              {/* Real-time pixel-inpainted Watermark Removal preview canvas */}
              {shouldRenderLiveWm && (
                <canvas
                  ref={wmCanvasRef}
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 h-full w-full will-change-transform ${
                    edit.fitMode === 'cover' ? 'object-cover' : 'object-contain'
                  }`}
                  style={{
                    filter: filterCss === 'none' ? undefined : filterCss,
                    transform: videoTransform,
                  }}
                />
              )}

              {/* Interactive Circular Brush Painting Overlay */}
              {showWatermarkEditor && onChangeWatermarkStrokes && (
                <WatermarkOverlay
                  strokes={wmStrokes}
                  brushSize={wmBrushSize}
                  showMask={compareWatermark}
                  onChangeStrokes={onChangeWatermarkStrokes}
                />
              )}

              {/* Before / After Live Split Overlay */}
              {compareEnhance && !showWatermarkEditor && (
                <>
                  <video
                    ref={beforeVideoRef}
                    src={mediaUrl}
                    preload="auto"
                    playsInline
                    muted
                    className={`pointer-events-none absolute inset-0 h-full w-full ${
                      edit.fitMode === 'cover' ? 'object-cover' : 'object-contain'
                    }`}
                    style={{
                      transform: videoTransform,
                      clipPath: `inset(0 ${100 - splitPct}% 0 0)`,
                    }}
                  />
                  <div
                    className="absolute inset-0 z-20 cursor-ew-resize select-none"
                    onPointerDown={(e) => {
                      setDraggingSplit(true);
                      e.currentTarget.setPointerCapture(e.pointerId);
                      const rect = e.currentTarget.getBoundingClientRect();
                      setSplitPct(Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100)));
                    }}
                    onPointerMove={(e) => {
                      if (!draggingSplit) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      setSplitPct(Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100)));
                    }}
                    onPointerUp={() => setDraggingSplit(false)}
                  >
                    <div
                      className="pointer-events-none absolute inset-y-0 w-[2px] bg-white shadow-[0_0_8px_rgba(0,0,0,0.65)]"
                      style={{ left: `${splitPct}%` }}
                    >
                      <span className="absolute left-1/2 top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[10px] font-bold text-[#0F172A] shadow-md">
                        ↔
                      </span>
                    </div>
                    <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white">
                      Original
                    </span>
                    <span className="pointer-events-none absolute right-2 top-2 rounded-md bg-[#7C3AED]/85 px-2 py-0.5 text-[10px] font-semibold text-white">
                      Enhanced
                    </span>
                  </div>
                </>
              )}
            </>
          ) : mediaUrl && mediaKind === 'audio' ? (
            <div className="flex h-full w-full flex-col items-center justify-center bg-[#10131C] px-6 text-center">
              <audio
                ref={mediaRef as RefObject<HTMLAudioElement>}
                src={mediaUrl}
                muted={isMuted || edit.mutedOriginal}
                onTimeUpdate={(e) => onTimeUpdate(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => onDurationChange(e.currentTarget.duration || 0)}
                onPlay={() => onPlayStateChange(true)}
                onPause={() => onPlayStateChange(false)}
                onEnded={() => onPlayStateChange(false)}
              />
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/[0.08] text-[#A78BFA]">
                <Music className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="mt-4 max-w-sm truncate font-display text-base font-semibold text-white">{title}</p>
              <p className="mt-1 font-mono text-xs tabular-nums text-white/60">Audio Track</p>
            </div>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-[#10131B] px-6 text-center">
              <p className="font-display text-base font-semibold text-white">Saved Transcript Mode</p>
              <p className="mt-1.5 max-w-sm text-sm text-white/65">
                Attach the original media file to preview live synced captions and export video.
              </p>
              <label className="snapy-gradient-btn mt-4 inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold">
                <Upload className="h-4 w-4" aria-hidden="true" />
                Attach Media
                <input
                  type="file"
                  accept="video/*,audio/*"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onAttachMedia(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          )}

          {/* Vignette overlay */}
          {edit.vignette > 0 && mediaKind === 'video' && (
            <div
              className="pointer-events-none absolute inset-0"
              aria-hidden="true"
              style={{
                background: `radial-gradient(ellipse at center, transparent ${Math.max(30, 82 - edit.vignette * 0.45)}%, rgba(0,0,0,${Math.min(0.85, edit.vignette / 110).toFixed(2)}) 100%)`,
              }}
            />
          )}

          {/* Fade In / Fade Out black overlay */}
          {fadeOpacity < 0.99 && (
            <div
              className="pointer-events-none absolute inset-0 bg-black"
              aria-hidden="true"
              style={{ opacity: Math.max(0, Math.min(1, 1 - fadeOpacity)) }}
            />
          )}

          {/* Cut range visual hint while paused inside cut */}
          {inCutRange && !isPlaying && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/55">
              <span className="rounded-xl bg-red-500/85 px-3 py-1.5 text-xs font-semibold text-white">
                Cut region (skipped on play & export)
              </span>
            </div>
          )}

          {/* Custom Text, Sticker, & Logo Overlays */}
          {activeOverlays.map((ov) => (
            <div
              key={ov.id}
              className="pointer-events-none absolute select-none"
              style={{
                left: `${ov.x}%`,
                top: `${ov.y}%`,
                opacity: ov.opacity,
                transform: `translate(-50%, -50%) rotate(${ov.rotation}deg) scale(${ov.scale})`,
              }}
            >
              {ov.kind === 'image' ? (
                <img
                  src={ov.content}
                  alt=""
                  className="max-h-24 max-w-[140px] object-contain drop-shadow-md"
                />
              ) : ov.kind === 'sticker' ? (
                <span className="text-4xl leading-none drop-shadow-md">{ov.content}</span>
              ) : (
                <span
                  className="inline-block whitespace-nowrap rounded-lg px-2.5 py-1 text-lg shadow-md"
                  style={{
                    color: ov.color || '#FFFFFF',
                    backgroundColor: ov.bgColor || 'rgba(0,0,0,0.45)',
                    fontFamily: FONT_FAMILY_CSS[ov.fontFamily || 'bricolage'],
                    fontWeight: ov.bold === false ? 500 : 800,
                  }}
                >
                  {ov.content}
                </span>
              )}
            </div>
          ))}

          {showSafeZone && edit.aspectRatio !== '9:16' && (
            <div
              className="pointer-events-none absolute inset-y-0 left-1/2 w-[31.6%] -translate-x-1/2 border-x border-dashed border-[#A78BFA]/85 bg-[#7C3AED]/[0.06]"
              aria-hidden="true"
            >
              <span className="absolute left-1/2 top-2 -translate-x-1/2 font-mono text-[10px] text-[#C4B5FD]">
                9:16 crop
              </span>
            </div>
          )}

          {showCaptions && activeSegment && (
            <div
              key={style.animation === 'slide' ? activeSegment.id : 'static-cue'}
              className={`pointer-events-none absolute inset-x-0 flex -translate-y-1/2 justify-center px-4 sm:px-8 ${
                style.animation === 'slide' ? 'cap-animate-slide' : ''
              }`}
              style={{ top: `${Math.max(10, Math.min(90, style.positionY))}%` }}
            >
              <div
                className={`text-center ${
                  style.lineMode === 'uniline' ? 'whitespace-nowrap' : ''
                }`}
                style={{
                  maxWidth: style.lineMode === 'uniline' ? '96%' : `${style.maxWidthPct}%`,
                  fontFamily: FONT_FAMILY_CSS[style.fontFamily],
                  fontSize:
                    style.lineMode === 'uniline'
                      ? `clamp(12px, ${(style.fontSize / 20).toFixed(2)}vw, ${Math.min(style.fontSize, 34)}px)`
                      : `clamp(14px, ${(style.fontSize / 17).toFixed(2)}vw, ${style.fontSize}px)`,
                  fontWeight:
                    style.fontFamily === 'anton'
                      ? 400
                      : style.fontFamily === 'bricolage' || style.fontFamily === 'poppins'
                        ? 800
                        : 700,
                  letterSpacing: `${style.letterSpacing}em`,
                  lineHeight: style.lineHeight,
                  backgroundColor: style.showBackground
                    ? hexToRgba(style.backgroundColor, style.bgOpacity)
                    : 'transparent',
                  padding: style.showBackground ? '0.32em 0.64em' : '0',
                  borderRadius: style.showBackground ? `${style.bgRadius}px` : '0',
                }}
              >
                {renderedWords.map((w, idx) => {
                  const dur = Math.max(0.08, w.end - w.start);
                  const isActive =
                    style.highlightActiveWord &&
                    currentTime >= w.start - 0.04 &&
                    currentTime <= w.end + 0.06;
                  const isPast = currentTime > w.end + 0.06;
                  const isFuture = currentTime < w.start - 0.04;
                  const wp = isPast
                    ? 1
                    : isActive
                      ? Math.max(0, Math.min(1, (currentTime - w.start) / dur))
                      : 0;

                  return (
                    <span key={`${w.word}-${idx}`}>
                      <KineticWord
                        word={w.word}
                        wordIndex={idx}
                        animation={style.animation}
                        style={style}
                        isActive={isActive}
                        isPast={isPast}
                        isFuture={isFuture}
                        wordProgress={wp}
                        animKey={activeSegment.id}
                      />
                      {idx < renderedWords.length - 1 ? ' ' : ''}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Compact Transport + Slim Scrub Bar (replaces bulky waveform) */}
      <div className="neo-card-sm space-y-1.5 rounded-2xl px-2.5 py-2 sm:px-3">
        {mediaUrl && (
          <div className="flex items-center gap-2">
            <span className="w-9 shrink-0 font-mono text-[10px] tabular-nums text-[var(--fg-muted)]">
              {formatTimestamp(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(0.1, duration || 1)}
              step={0.05}
              value={Math.min(currentTime, Math.max(0.1, duration || 1))}
              onChange={(e) => onSeek(Number(e.target.value))}
              className="studio-slider flex-1"
              aria-label="Seek timeline"
            />
            <span className="w-9 shrink-0 text-right font-mono text-[10px] tabular-nums text-[var(--fg-subtle)]">
              {formatTimestamp(duration)}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!mediaUrl}
              onClick={() => onSeek(Math.max(trimStart, currentTime - 3))}
              className="neo-btn flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-40 cursor-pointer"
              aria-label="Back 3 seconds"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              disabled={!mediaUrl}
              onClick={onTogglePlay}
              className="snapy-gradient-btn flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-40 cursor-pointer"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current ml-0.5" />}
            </button>

            <button
              type="button"
              disabled={!mediaUrl}
              onClick={() => onSeek(Math.min(trimEnd, currentTime + 3))}
              className="neo-btn flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-40 cursor-pointer"
              aria-label="Forward 3 seconds"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Playback speed"
              value={edit.speed || playbackRate}
              onChange={(e) => onChangeSpeed(Number(e.target.value))}
              className="neo-inset-sm h-8 rounded-lg px-1.5 font-mono text-[11px] tabular-nums text-[var(--fg)] focus:outline-none cursor-pointer"
            >
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => (
                <option key={r} value={r}>
                  {r}x
                </option>
              ))}
            </select>

            {onCaptureCover && mediaKind === 'video' && mediaUrl && (
              <button
                type="button"
                onClick={onCaptureCover}
                className="neo-btn flex h-8 w-8 items-center justify-center rounded-lg text-[var(--fg-muted)] cursor-pointer"
                aria-label="Set frame as cover"
                title="Set current frame as cover"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSafeZone((v) => !v)}
              className={`flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                showSafeZone ? 'accent-icon-btn' : 'neo-btn text-[var(--fg-muted)]'
              }`}
              title="Toggle 9:16 crop guide"
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">9:16</span>
            </button>

            {onToggleWatermark && mediaKind === 'video' && mediaUrl && (
              <button
                type="button"
                onClick={onToggleWatermark}
                aria-pressed={showWatermarkEditor}
                className={`flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer ${
                  showWatermarkEditor ? 'snapy-gradient-btn' : 'neo-btn text-[var(--fg-muted)]'
                }`}
                aria-label="Watermark remover brush"
                title="Select watermark area"
              >
                <Eraser className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowCaptions((v) => !v)}
              className={`flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer ${
                showCaptions ? 'accent-icon-btn' : 'neo-btn text-[var(--fg-muted)]'
              }`}
              aria-label="Toggle captions"
            >
              <Subtitles className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              className="neo-btn flex h-8 w-8 items-center justify-center rounded-lg text-[var(--fg-muted)] cursor-pointer"
              aria-label={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || edit.mutedOriginal ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
