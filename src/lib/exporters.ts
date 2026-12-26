import type { CaptionSegment, CaptionStyle, OverlayItem, VideoEditConfig } from '../types/captions';
import { applyTextCase, FONT_FAMILY_CSS, hexToRgba } from './presets';
import {
  buildFilterCss,
  computeFadeOpacity,
  DEFAULT_VIDEO_EDIT_CONFIG,
  findCutRangeAt,
  getEffectiveEnhance,
  getMotionTransform,
  getOutputDimensions,
  getVideoBitrateForQuality,
} from './editDefaults';
import { applyWatermarkRemovalToCanvas } from './watermarkRemover';
import { tryExportWithWebCodecs } from './webcodecsExporter';

function toSrtTime(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.min(999, Math.round((safe - Math.floor(safe)) * 1000));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function toVttTime(sec: number): string {
  return toSrtTime(sec).replace(',', '.');
}

export function buildSrtContent(segments: CaptionSegment[]): string {
  return segments
    .map((seg, i) => {
      const prefix = seg.speaker ? `${seg.speaker}: ` : '';
      return `${i + 1}\n${toSrtTime(seg.start)} --> ${toSrtTime(seg.end)}\n${prefix}${seg.text.trim()}\n`;
    })
    .join('\n');
}

export function buildVttContent(segments: CaptionSegment[]): string {
  const body = segments
    .map((seg) => {
      const prefix = seg.speaker ? `<v ${seg.speaker}>` : '';
      return `${toVttTime(seg.start)} --> ${toVttTime(seg.end)}\n${prefix}${seg.text.trim()}\n`;
    })
    .join('\n');
  return `WEBVTT\n\n${body}`;
}

export function buildTxtContent(segments: CaptionSegment[]): string {
  return segments
    .map((seg) => (seg.speaker ? `[${seg.speaker}] ${seg.text.trim()}` : seg.text.trim()))
    .join('\n');
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function slugifyTitle(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'snapyflow-captions';
}

export function rebuildWordTimings(text: string, start: number, end: number) {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const safeStart = Math.max(0, start);
  const safeEnd = Math.max(safeStart + 0.2, end);
  const totalWeight = tokens.reduce((acc, w) => acc + Math.max(1, w.replace(/[^\p{L}\p{N}]/gu, '').length), 0);
  let cursor = safeStart;
  return tokens.map((word, idx) => {
    const weight = Math.max(1, word.replace(/[^\p{L}\p{N}]/gu, '').length);
    const share = (weight / totalWeight) * (safeEnd - safeStart);
    const wStart = Number(cursor.toFixed(3));
    const wEnd = idx === tokens.length - 1 ? Number(safeEnd.toFixed(3)) : Number(Math.min(safeEnd, cursor + share).toFixed(3));
    cursor = wEnd;
    return { word, start: wStart, end: Math.max(wStart + 0.05, wEnd) };
  });
}

function drawCaptionOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  seg: CaptionSegment,
  currentTime: number,
  style: CaptionStyle,
) {
  const scale = Math.min(width / 1280, height / 720);
  const fontSize = Math.max(18, Math.round(style.fontSize * Math.max(0.75, scale * 1.15)));
  const fontFamily = FONT_FAMILY_CSS[style.fontFamily];
  const fontWeight =
    style.fontFamily === 'anton'
      ? '400'
      : style.fontFamily === 'bricolage' || style.fontFamily === 'poppins'
        ? '800'
        : '700';

  ctx.save();
  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  ctx.textBaseline = 'middle';

  const isUniline = style.lineMode === 'uniline';
  const maxLineWidth = width * ((isUniline ? Math.max(92, style.maxWidthPct) : style.maxWidthPct) / 100);
  const words =
    seg.words && seg.words.length > 0
      ? seg.words
      : rebuildWordTimings(seg.text, seg.start, seg.end);

  let effectiveFontSize = fontSize;
  let spaceWidth = ctx.measureText(' ').width * (1 + Math.max(0, style.letterSpacing * 2));
  const lines: Array<Array<{ display: string; start: number; end: number; width: number }>> = [];

  if (isUniline) {
    let singleLine = words.map((w) => {
      const display = applyTextCase(w.word, style.textCase);
      return { display, start: w.start, end: w.end, width: ctx.measureText(display).width };
    });
    const totalW = singleLine.reduce((s, item, i) => s + item.width + (i > 0 ? spaceWidth : 0), 0);
    if (totalW > maxLineWidth && totalW > 0) {
      const fitScale = Math.max(0.5, maxLineWidth / totalW);
      effectiveFontSize = Math.max(14, Math.floor(fontSize * fitScale));
      ctx.font = `${fontWeight} ${effectiveFontSize}px ${fontFamily}`;
      spaceWidth = ctx.measureText(' ').width * (1 + Math.max(0, style.letterSpacing * 2));
      singleLine = words.map((w) => {
        const display = applyTextCase(w.word, style.textCase);
        return { display, start: w.start, end: w.end, width: ctx.measureText(display).width };
      });
    }
    if (singleLine.length > 0) lines.push(singleLine);
  } else {
    let currentLine: Array<{ display: string; start: number; end: number; width: number }> = [];
    let currentWidth = 0;
    for (const w of words) {
      const display = applyTextCase(w.word, style.textCase);
      const ww = ctx.measureText(display).width;
      if (currentLine.length > 0 && currentWidth + spaceWidth + ww > maxLineWidth) {
        lines.push(currentLine);
        currentLine = [];
        currentWidth = 0;
      }
      currentLine.push({ display, start: w.start, end: w.end, width: ww });
      currentWidth += (currentLine.length > 1 ? spaceWidth : 0) + ww;
    }
    if (currentLine.length > 0) lines.push(currentLine);
  }

  const lineHeight = effectiveFontSize * style.lineHeight;
  const totalHeight = lines.length * lineHeight;
  const blockCenterY = height * (Math.max(8, Math.min(92, style.positionY)) / 100);

  const padX = Math.round(fontSize * 0.48);
  const padY = Math.round(fontSize * 0.28);

  let cueOffsetY = 0;
  let cueAlpha = 1;
  if (style.animation === 'slide') {
    const segElapsed = Math.max(0, currentTime - seg.start);
    const t = Math.min(1, segElapsed / 0.22);
    const ease = 1 - Math.pow(1 - t, 3);
    cueOffsetY = (1 - ease) * fontSize * 0.42;
    cueAlpha = Math.max(0.01, ease);
  }

  ctx.globalAlpha = cueAlpha;

  if (style.showBackground) {
    const widest = Math.max(
      ...lines.map((ln) => ln.reduce((s, item, i) => s + item.width + (i > 0 ? spaceWidth : 0), 0)),
    );
    const boxW = widest + padX * 2;
    const boxH = totalHeight + padY * 2;
    const bx = (width - boxW) / 2;
    const by = blockCenterY + cueOffsetY - boxH / 2;
    const radius = Math.min(boxH / 2, style.bgRadius * Math.max(0.75, scale));

    ctx.fillStyle = hexToRgba(style.backgroundColor, style.bgOpacity);
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, radius);
    ctx.fill();
  }

  let globalWordIdx = 0;
  lines.forEach((line, lineIdx) => {
    const lineW = line.reduce((s, item, i) => s + item.width + (i > 0 ? spaceWidth : 0), 0);
    let x = (width - lineW) / 2;
    const y = blockCenterY + cueOffsetY - totalHeight / 2 + lineHeight * (lineIdx + 0.5);

    for (const item of line) {
      const idx = globalWordIdx++;
      const dur = Math.max(0.08, item.end - item.start);
      const isActive =
        style.highlightActiveWord && currentTime >= item.start - 0.04 && currentTime <= item.end + 0.06;
      const isPast = currentTime > item.end + 0.06;
      const isFuture = currentTime < item.start - 0.04;
      const wordProgress = isPast ? 1 : isActive ? Math.max(0, Math.min(1, (currentTime - item.start) / dur)) : 0;

      let drawText = item.display;
      if (style.animation === 'typewriter') {
        if (isFuture) {
          x += item.width + spaceWidth;
          continue;
        }
        if (isActive) {
          const chars = Math.max(1, Math.ceil(item.display.length * Math.min(1, wordProgress * 1.18)));
          drawText = item.display.slice(0, chars);
        }
      }

      ctx.save();
      const baseAlpha = cueAlpha * (isFuture && style.dimInactive && style.animation !== 'typewriter' ? 0.38 : 1);
      ctx.globalAlpha = baseAlpha;

      const cx = x + item.width / 2;

      if (isActive && style.animation === 'pop') {
        const s = wordProgress < 0.35 ? 0.9 + (wordProgress / 0.35) * 0.2 : 1.07;
        ctx.translate(cx, y);
        ctx.scale(s, s);
        ctx.translate(-cx, -y);
      } else if (isActive && style.animation === 'bounce') {
        const hop = Math.sin(Math.min(1, wordProgress * 2.2) * Math.PI);
        const s = 1 + hop * 0.1;
        ctx.translate(cx, y - hop * fontSize * 0.14);
        ctx.scale(s, s);
        ctx.translate(-cx, -y);
      } else if (isActive && style.animation === 'tilt') {
        const angle = (idx % 2 === 0 ? -2.8 : 2.8) * (Math.PI / 180);
        ctx.translate(cx, y);
        ctx.rotate(angle);
        ctx.scale(1.06, 1.06);
        ctx.translate(-cx, -y);
      } else if (isActive && style.animation === 'flip') {
        const p = Math.min(1, wordProgress / 0.45);
        const scaleY = Math.max(0.08, Math.sin(p * (Math.PI / 2)));
        ctx.translate(cx, y);
        ctx.scale(1, scaleY);
        ctx.translate(-cx, -y);
        ctx.globalAlpha = baseAlpha * p;
      } else if (isActive && style.animation === 'blur-in') {
        const p = Math.min(1, wordProgress / 0.45);
        ctx.filter = `blur(${((1 - p) * 5 * Math.max(0.6, scale)).toFixed(1)}px)`;
        ctx.globalAlpha = baseAlpha * (0.25 + 0.75 * p);
      }

      if (isActive && style.animation === 'word-box') {
        const bpX = fontSize * 0.18;
        const bpY = fontSize * 0.14;
        ctx.fillStyle = style.wordBoxColor || style.highlightColor;
        ctx.beginPath();
        ctx.roundRect(x - bpX, y - fontSize / 2 - bpY * 0.5, item.width + bpX * 2, fontSize + bpY, fontSize * 0.24);
        ctx.fill();
      }

      if (isActive && style.animation === 'underline') {
        const sweepW = (item.width + fontSize * 0.1) * Math.min(1, wordProgress / 0.35);
        ctx.fillStyle = style.wordBoxColor || style.highlightColor;
        ctx.beginPath();
        ctx.roundRect(x - fontSize * 0.05, y + fontSize * 0.46, sweepW, Math.max(3, fontSize * 0.14), fontSize * 0.07);
        ctx.fill();
      }

      if (isActive && style.animation === 'glow') {
        ctx.shadowColor = style.highlightColor;
        ctx.shadowBlur = fontSize * 0.48;
      } else if (style.textShadow && !(isActive && style.animation === 'word-box')) {
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = fontSize * 0.16;
        ctx.shadowOffsetY = fontSize * 0.06;
      }

      if (style.animation === 'karaoke-fill') {
        ctx.fillStyle = style.dimInactive ? hexToRgba(style.textColor, 0.38) : style.textColor;
        ctx.fillText(drawText, x, y);

        const fillW = item.width * (isPast ? 1 : isActive ? wordProgress : 0);
        if (fillW > 0.5) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(x - 2, y - fontSize * 0.75, fillW + 4, fontSize * 1.5);
          ctx.clip();
          if (style.useGradientHighlight && style.gradientEndColor) {
            const grad = ctx.createLinearGradient(x, y, x + item.width, y);
            grad.addColorStop(0, style.highlightColor);
            grad.addColorStop(1, style.gradientEndColor);
            ctx.fillStyle = grad;
          } else {
            ctx.fillStyle = style.highlightColor;
          }
          ctx.fillText(drawText, x, y);
          ctx.restore();
        }
      } else {
        if (style.strokeWidth > 0) {
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(1.5, style.strokeWidth * scale * 1.45);
          ctx.strokeStyle = style.outlineColor || '#000000';
          ctx.strokeText(drawText, x, y);
        }

        if (isActive && style.useGradientHighlight && style.gradientEndColor) {
          const grad = ctx.createLinearGradient(x, y - fontSize / 2, x + item.width, y + fontSize / 2);
          grad.addColorStop(0, style.highlightColor);
          grad.addColorStop(1, style.gradientEndColor);
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = isActive ? style.highlightColor : style.textColor;
        }

        ctx.fillText(drawText, x, y);
      }

      ctx.restore();
      x += item.width + spaceWidth;
    }
  });

  ctx.restore();
}

function drawOverlaysOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  overlays: OverlayItem[],
  imageMap: Map<string, HTMLImageElement>,
  currentTime: number,
) {
  const unit = Math.min(width, height);
  for (const ov of overlays) {
    const startOk = currentTime >= (ov.startSec || 0) - 0.05;
    const endOk = ov.endSec <= 0 || currentTime <= ov.endSec + 0.05;
    if (!startOk || !endOk) continue;

    ctx.save();
    const cx = (ov.x / 100) * width;
    const cy = (ov.y / 100) * height;
    ctx.translate(cx, cy);
    ctx.rotate((ov.rotation * Math.PI) / 180);
    ctx.scale(ov.scale, ov.scale);
    ctx.globalAlpha = Math.max(0.05, Math.min(1, ov.opacity));

    if (ov.kind === 'image') {
      const img = imageMap.get(ov.id);
      if (img && img.naturalWidth > 0) {
        const targetW = Math.min(width * 0.28, unit * 0.3);
        const ratio = img.naturalHeight / img.naturalWidth;
        const drawW = targetW;
        const drawH = targetW * ratio;
        ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      }
    } else if (ov.kind === 'sticker') {
      const sz = Math.round(unit * 0.09);
      ctx.font = `${sz}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ov.content, 0, 0);
    } else {
      const sz = Math.round(unit * 0.048);
      const ff = FONT_FAMILY_CSS[ov.fontFamily || 'bricolage'];
      ctx.font = `${ov.bold === false ? '500' : '800'} ${sz}px ${ff}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const metrics = ctx.measureText(ov.content);
      const padX = sz * 0.48;
      const padY = sz * 0.28;
      const boxW = metrics.width + padX * 2;
      const boxH = sz + padY * 2;
      if (ov.bgColor && ov.bgColor !== 'transparent') {
        ctx.fillStyle = ov.bgColor;
        ctx.beginPath();
        ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, sz * 0.25);
        ctx.fill();
      }
      ctx.fillStyle = ov.color || '#FFFFFF';
      ctx.fillText(ov.content, 0, 0);
    }

    ctx.restore();
  }
}

export interface ExportClipSource {
  url: string;
  trimStartSec?: number;
  trimEndSec?: number;
  durationSec?: number;
}

export async function exportBurnedInVideo(options: {
  mediaUrl: string;
  clips?: ExportClipSource[];
  segments: CaptionSegment[];
  style: CaptionStyle;
  edit?: VideoEditConfig;
  musicUrl?: string | null;
  fileName: string;
  onProgress: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; ext: string }> {
  const { mediaUrl, clips, segments, style, musicUrl, onProgress, signal } = options;
  const edit = options.edit || DEFAULT_VIDEO_EDIT_CONFIG;

  const effectiveClips: ExportClipSource[] =
    Array.isArray(clips) && clips.length > 0
      ? clips
      : [
          {
            url: mediaUrl,
            trimStartSec: edit.trimStartSec || 0,
            trimEndSec: edit.trimEndSec || 0,
          },
        ];

  // Probe dimensions quickly from first clip so WebCodecs can export sharp High-Profile MP4
  let probeW = 1280;
  let probeH = 720;
  const exportQuality = edit.exportQuality || (edit.upscaleExport ? '1080p' : 'original');
  try {
    const metaVid = document.createElement('video');
    if (/^https?:\/\//i.test(effectiveClips[0].url)) metaVid.crossOrigin = 'anonymous';
    metaVid.preload = 'metadata';
    metaVid.src = effectiveClips[0].url;
    await new Promise<void>((resolve) => {
      const timer = window.setTimeout(() => resolve(), 6000);
      metaVid.onloadedmetadata = () => {
        window.clearTimeout(timer);
        if (metaVid.videoWidth > 0 && metaVid.videoHeight > 0) {
          probeW = metaVid.videoWidth;
          probeH = metaVid.videoHeight;
        }
        resolve();
      };
      metaVid.onerror = () => {
        window.clearTimeout(timer);
        resolve();
      };
    });
    metaVid.removeAttribute('src');
    metaVid.load();
  } catch {
    // use default dimensions
  }

  const outDims = getOutputDimensions(probeW, probeH, edit.aspectRatio, exportQuality);
  const outW = Math.max(2, Math.floor(outDims.width / 2) * 2);
  const outH = Math.max(2, Math.floor(outDims.height / 2) * 2);
  const enh = getEffectiveEnhance(edit);
  const filterCss = buildFilterCss(edit, { skipSharpenUrl: true });
  const dstRatio = outW / outH;
  const hasWm = Boolean(
    (edit.watermarkStrokes && edit.watermarkStrokes.length > 0) ||
      (edit.watermarkRegions && edit.watermarkRegions.length > 0),
  );

  // Preload image overlays once for both WebCodecs and MediaRecorder paths
  const preloadedOverlays = new Map<string, HTMLImageElement>();
  if (edit.overlays.some((o) => o.kind === 'image')) {
    await Promise.all(
      edit.overlays
        .filter((o) => o.kind === 'image')
        .map(
          (ov) =>
            new Promise<void>((resolve) => {
              const img = new Image();
              img.onload = () => {
                preloadedOverlays.set(ov.id, img);
                resolve();
              };
              img.onerror = () => resolve();
              img.src = ov.content;
            }),
        ),
    );
  }

  // Primary path: Hardware-accelerated WebCodecs + mp4-muxer (razor-sharp, zero-shake, fast!)
  if (!signal?.aborted) {
    try {
      const wcSharpenCanvas = enh.sharpness > 8 ? document.createElement('canvas') : null;
      if (wcSharpenCanvas) {
        wcSharpenCanvas.width = outW;
        wcSharpenCanvas.height = outH;
      }
      const wcSharpenCtx = wcSharpenCanvas ? wcSharpenCanvas.getContext('2d') : null;
      if (wcSharpenCtx) {
        wcSharpenCtx.imageSmoothingEnabled = true;
        wcSharpenCtx.imageSmoothingQuality = 'high';
      }

      const wcResult = await tryExportWithWebCodecs({
        clips: effectiveClips,
        width: outW,
        height: outH,
        edit,
        musicUrl,
        onProgress,
        signal,
        drawFrame: (ctx, video, globalOutT, clipLocalT, _clipSpan, totalOutDur) => {
          const srcW = video.videoWidth || probeW;
          const srcH = video.videoHeight || probeH;
          const srcRatio = srcW / srcH;

          let drawW = outW;
          let drawH = outH;
          if (edit.fitMode === 'cover') {
            if (srcRatio > dstRatio) {
              drawH = outH;
              drawW = outH * srcRatio;
            } else {
              drawW = outW;
              drawH = outW / srcRatio;
            }
          } else {
            if (srcRatio > dstRatio) {
              drawW = outW;
              drawH = outW / srcRatio;
            } else {
              drawH = outH;
              drawW = outH * srcRatio;
            }
          }

          const snappedW = Math.round(drawW);
          const snappedH = Math.round(drawH);
          const snappedX = Math.round((outW - snappedW) / 2);
          const snappedY = Math.round((outH - snappedH) / 2);

          ctx.save();
          if (snappedX > 0 || snappedY > 0 || snappedW < outW || snappedH < outH) {
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, outW, outH);
          }

          const progress = Math.max(0, Math.min(1, globalOutT / Math.max(0.1, totalOutDur)));
          const motion = getMotionTransform(edit.motion, progress, globalOutT);
          const isIdentityTransform =
            edit.rotation === 0 && !edit.flipH && !edit.flipV && edit.motion === 'none';

          ctx.filter = filterCss;
          if (isIdentityTransform) {
            ctx.drawImage(video, snappedX, snappedY, snappedW, snappedH);
          } else {
            const sx = (edit.flipH ? -1 : 1) * motion.scale;
            const sy = (edit.flipV ? -1 : 1) * motion.scale;
            ctx.translate(
              outW / 2 + (motion.translateX / 100) * outW,
              outH / 2 + (motion.translateY / 100) * outH,
            );
            ctx.rotate((edit.rotation * Math.PI) / 180);
            ctx.scale(sx, sy);
            ctx.drawImage(video, -snappedW / 2, -snappedH / 2, snappedW, snappedH);
          }
          ctx.restore();

          if (enh.sharpness > 8 && wcSharpenCanvas && wcSharpenCtx) {
            wcSharpenCtx.clearRect(0, 0, outW, outH);
            wcSharpenCtx.drawImage(ctx.canvas, 0, 0);
            ctx.save();
            ctx.globalCompositeOperation = 'overlay';
            ctx.globalAlpha = Math.min(0.24, (enh.sharpness / 100) * 0.2);
            ctx.filter = `contrast(${(1.12 + (enh.sharpness / 100) * 0.28).toFixed(2)})`;
            ctx.drawImage(wcSharpenCanvas, 0, 0);
            ctx.restore();
          }

          if (hasWm) {
            applyWatermarkRemovalToCanvas(
              ctx,
              outW,
              outH,
              snappedX,
              snappedY,
              snappedW,
              snappedH,
              edit.watermarkRegions,
              'inpaint',
              85,
              edit.watermarkStrokes,
            );
          }

          if (edit.vignette > 0) {
            const innerR = Math.min(outW, outH) * Math.max(0.22, 0.52 - edit.vignette * 0.0028);
            const outerR = Math.hypot(outW, outH) * 0.56;
            const grad = ctx.createRadialGradient(outW / 2, outH / 2, innerR, outW / 2, outH / 2, outerR);
            grad.addColorStop(0, 'rgba(0,0,0,0)');
            grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.86, edit.vignette / 105).toFixed(2)})`);
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, outW, outH);
          }

          const captionTime = effectiveClips.length === 1 && edit.cutRanges.length === 0 ? clipLocalT : globalOutT;

          if (edit.overlays.length > 0) {
            drawOverlaysOnCanvas(ctx, outW, outH, edit.overlays, preloadedOverlays, captionTime);
          }

          const activeSeg = segments.find((s) => captionTime >= s.start && captionTime <= s.end);
          if (activeSeg) {
            drawCaptionOnCanvas(ctx, outW, outH, activeSeg, captionTime, style);
          }

          const fadeOpacity = computeFadeOpacity(globalOutT, 0, totalOutDur, edit.fadeInSec, edit.fadeOutSec);
          if (fadeOpacity < 0.99) {
            ctx.fillStyle = `rgba(0,0,0,${Math.max(0, Math.min(1, 1 - fadeOpacity)).toFixed(3)})`;
            ctx.fillRect(0, 0, outW, outH);
          }
        },
      });
      if (wcResult) return wcResult;
    } catch (wcErr) {
      if (wcErr instanceof Error && wcErr.message === 'Export cancelled.') throw wcErr;
      // Gracefully fall back to upgraded MediaRecorder below if browser WebCodecs rejected config
      console.warn('[SnapyFlow WebCodecs fallback to MediaRecorder]', wcErr);
    }
  }

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Your browser does not support in-browser video export. Download SRT or VTT instead.');
  }

  // Real multi-clip sequential stitch export when 2+ clips exist (MediaRecorder fallback)
  if (Array.isArray(clips) && clips.length > 1) {
    return exportMultiClipVideo({
      clips,
      segments,
      style,
      edit,
      musicUrl,
      onProgress,
      signal,
    });
  }

  const video = document.createElement('video');
  if (/^https?:\/\//i.test(mediaUrl)) {
    video.crossOrigin = 'anonymous';
  }
  video.preload = 'auto';
  video.src = mediaUrl;
  video.playsInline = true;
  video.muted = false;
  video.playbackRate = edit.speed && edit.speed > 0 ? edit.speed : 1;

  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('Timed out loading video for export. Please try again.'));
    }, 15000);
    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      resolve();
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('Could not load video for export.'));
    };
  });

  const srcW = video.videoWidth || 1280;
  const srcH = video.videoHeight || 720;
  const fullDuration = Math.max(0.5, video.duration || 1);
  const trimStart = Math.max(0, Math.min(fullDuration - 0.2, edit.trimStartSec || 0));
  const trimEnd = edit.trimEndSec > trimStart ? Math.min(fullDuration, edit.trimEndSec) : fullDuration;
  const clipSpan = Math.max(0.2, trimEnd - trimStart);

  const { width, height } = getOutputDimensions(srcW, srcH, edit.aspectRatio, exportQuality);

  // Preload image overlays
  const overlayImages = new Map<string, HTMLImageElement>();
  await Promise.all(
    edit.overlays
      .filter((o) => o.kind === 'image')
      .map(
        (ov) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => {
              overlayImages.set(ov.id, img);
              resolve();
            };
            img.onerror = () => resolve();
            img.src = ov.content;
          }),
      ),
  );

  // Optional background music/voiceover track
  let musicEl: HTMLAudioElement | null = null;
  if (musicUrl) {
    musicEl = document.createElement('audio');
    musicEl.src = musicUrl;
    musicEl.crossOrigin = 'anonymous';
    musicEl.loop = Boolean(edit.musicLoop);
    musicEl.playbackRate = edit.speed && edit.speed > 0 ? edit.speed : 1;
    await new Promise<void>((resolve) => {
      musicEl!.onloadedmetadata = () => resolve();
      musicEl!.onerror = () => {
        musicEl = null;
        resolve();
      };
    });
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Offscreen copy canvas avoids buggy self-draw with ctx.filter on Safari/WebKit
  const sharpenCanvas = enh.sharpness > 8 ? document.createElement('canvas') : null;
  if (sharpenCanvas) {
    sharpenCanvas.width = width;
    sharpenCanvas.height = height;
  }
  const sharpenCtx = sharpenCanvas ? sharpenCanvas.getContext('2d') : null;
  if (sharpenCtx) {
    sharpenCtx.imageSmoothingEnabled = true;
    sharpenCtx.imageSmoothingQuality = 'high';
  }

  // Use manual captureStream(0) + requestFrame() so MediaRecorder captures ONLY complete
  // frames locked to real decoded video frames (zero duplicate/half-drawn shaky frames!)
  const probeStream = canvas.captureStream(0);
  const probeTrack = probeStream.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined;
  const supportsManualPush = typeof probeTrack?.requestFrame === 'function';
  let canvasStream: MediaStream;
  let pushFrame: () => void;
  if (supportsManualPush && probeTrack?.requestFrame) {
    canvasStream = probeStream;
    pushFrame = () => {
      try {
        probeTrack.requestFrame?.();
      } catch {
        // ignore if track ended
      }
    };
  } else {
    probeStream.getTracks().forEach((tr) => tr.stop());
    canvasStream = canvas.captureStream(30);
    pushFrame = () => {};
  }

  // WebAudio graph: original audio (with optional voice cleanup EQ + compressor) + music/voiceover mix
  let audioCtx: AudioContext | null = null;
  let musicGain: GainNode | null = null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => {});
    }
    const dest = audioCtx.createMediaStreamDestination();

    const origSource = audioCtx.createMediaElementSource(video);
    const origGain = audioCtx.createGain();
    origGain.gain.value = edit.mutedOriginal ? 0 : Math.max(0, Math.min(1.5, edit.originalVolume));

    if (edit.voiceClean) {
      const highpass = audioCtx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 95;
      const compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.value = -20;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.15;
      origSource.connect(highpass);
      highpass.connect(compressor);
      compressor.connect(origGain);
    } else {
      origSource.connect(origGain);
    }
    origGain.connect(dest);

    if (musicEl) {
      const musicSource = audioCtx.createMediaElementSource(musicEl);
      musicGain = audioCtx.createGain();
      musicGain.gain.value = Math.max(0, Math.min(1.5, edit.musicVolume));
      musicSource.connect(musicGain);
      musicGain.connect(dest);
    }

    dest.stream.getAudioTracks().forEach((track) => canvasStream.addTrack(track));
  } catch {
    // Silent fallback if audio routing blocked
  }

  const mimeCandidates = [
    'video/mp4;codecs=avc1.640028,mp4a.40.2',
    'video/mp4;codecs=avc1.4d0028,mp4a.40.2',
    'video/mp4;codecs=avc1.42e028,mp4a.40.2',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ];
  const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const ext = chosenMime.includes('mp4') ? 'mp4' : 'webm';

  const videoBitsPerSecond = getVideoBitrateForQuality(exportQuality, width, height);
  let recorder: MediaRecorder;
  try {
    recorder = chosenMime
      ? new MediaRecorder(canvasStream, { mimeType: chosenMime, videoBitsPerSecond })
      : new MediaRecorder(canvasStream, { videoBitsPerSecond });
  } catch {
    try {
      recorder = chosenMime
        ? new MediaRecorder(canvasStream, { mimeType: chosenMime })
        : new MediaRecorder(canvasStream);
    } catch {
      recorder = new MediaRecorder(canvasStream);
    }
  }

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  if (Math.abs(video.currentTime - trimStart) > 0.05) {
    video.currentTime = trimStart;
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      video.addEventListener('seeked', done, { once: true });
      setTimeout(done, 450);
    });
  }

  const srcRatio = srcW / srcH;

  const drawVideoFrame = (t: number) => {
    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);

    const progress = Math.max(0, Math.min(1, (t - trimStart) / clipSpan));
    const motion = getMotionTransform(edit.motion, progress, t);
    const isIdentityTransform =
      edit.rotation === 0 && !edit.flipH && !edit.flipV && edit.motion === 'none';

    let drawW = width;
    let drawH = height;
    if (edit.fitMode === 'cover') {
      if (srcRatio > dstRatio) {
        drawH = height;
        drawW = height * srcRatio;
      } else {
        drawW = width;
        drawH = width / srcRatio;
      }
    } else {
      if (srcRatio > dstRatio) {
        drawW = width;
        drawH = width / srcRatio;
      } else {
        drawH = height;
        drawW = height * srcRatio;
      }
    }

    const snappedW = Math.round(drawW);
    const snappedH = Math.round(drawH);
    const snappedX = Math.round((width - snappedW) / 2);
    const snappedY = Math.round((height - snappedH) / 2);

    ctx.filter = filterCss;
    if (isIdentityTransform) {
      // Pixel-exact integer blit: zero transform rounding jitter or shimmer!
      ctx.drawImage(video, snappedX, snappedY, snappedW, snappedH);
    } else {
      const sx = (edit.flipH ? -1 : 1) * motion.scale;
      const sy = (edit.flipV ? -1 : 1) * motion.scale;
      ctx.translate(
        width / 2 + (motion.translateX / 100) * width,
        height / 2 + (motion.translateY / 100) * height,
      );
      ctx.rotate((edit.rotation * Math.PI) / 180);
      ctx.scale(sx, sy);
      ctx.drawImage(video, -snappedW / 2, -snappedH / 2, snappedW, snappedH);
    }
    ctx.restore();

    // Subtle GPU-accelerated crispness boost using offscreen copy (safe in all browsers)
    if (enh.sharpness > 8 && sharpenCanvas && sharpenCtx) {
      sharpenCtx.clearRect(0, 0, width, height);
      sharpenCtx.drawImage(canvas, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = Math.min(0.24, (enh.sharpness / 100) * 0.2);
      ctx.filter = `contrast(${(1.12 + (enh.sharpness / 100) * 0.28).toFixed(2)})`;
      ctx.drawImage(sharpenCanvas, 0, 0);
      ctx.restore();
    }

    // Real crisp pixel-level Watermark Removal (aligned pixel-exact with drawn frame)
    if (
      (edit.watermarkStrokes && edit.watermarkStrokes.length > 0) ||
      (edit.watermarkRegions && edit.watermarkRegions.length > 0)
    ) {
      applyWatermarkRemovalToCanvas(
        ctx,
        width,
        height,
        snappedX,
        snappedY,
        snappedW,
        snappedH,
        edit.watermarkRegions,
        'inpaint',
        85,
        edit.watermarkStrokes,
      );
    }

    // Vignette
    if (edit.vignette > 0) {
      const innerR = Math.min(width, height) * Math.max(0.22, 0.52 - edit.vignette * 0.0028);
      const outerR = Math.hypot(width, height) * 0.56;
      const grad = ctx.createRadialGradient(width / 2, height / 2, innerR, width / 2, height / 2, outerR);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.86, edit.vignette / 105).toFixed(2)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    // Overlays
    if (edit.overlays.length > 0) {
      drawOverlaysOnCanvas(ctx, width, height, edit.overlays, overlayImages, t);
    }

    // Captions
    const activeSeg = segments.find((s) => t >= s.start && t <= s.end);
    if (activeSeg) {
      drawCaptionOnCanvas(ctx, width, height, activeSeg, t, style);
    }

    // Fade in / out black overlay
    const fadeOpacity = computeFadeOpacity(t, trimStart, trimEnd, edit.fadeInSec, edit.fadeOutSec);
    if (fadeOpacity < 0.99) {
      ctx.fillStyle = `rgba(0,0,0,${Math.max(0, Math.min(1, 1 - fadeOpacity)).toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
    }
  };

  return new Promise<{ blob: Blob; ext: string }>((resolve, reject) => {
    const hasRVFC = typeof (video as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
      cancelVideoFrameCallback?: (handle: number) => void;
    }).requestVideoFrameCallback === 'function';
    let rafId = 0;
    let rvfcId = 0;
    let finished = false;
    let lastCutJump = -1;

    const cancelFrameLoop = () => {
      cancelAnimationFrame(rafId);
      if (hasRVFC && rvfcId) {
        try {
          (video as HTMLVideoElement & { cancelVideoFrameCallback?: (h: number) => void })
            .cancelVideoFrameCallback?.(rvfcId);
        } catch {
          // ignore
        }
        rvfcId = 0;
      }
    };

    const cleanup = () => {
      cancelFrameLoop();
      video.pause();
      if (musicEl) {
        musicEl.pause();
        musicEl.removeAttribute('src');
        musicEl.load();
      }
      canvasStream.getTracks().forEach((t) => t.stop());
      if (audioCtx) audioCtx.close().catch(() => {});
      video.removeAttribute('src');
      video.load();
    };

    const onAbort = () => {
      if (finished) return;
      finished = true;
      if (recorder.state !== 'inactive') recorder.stop();
      cleanup();
      reject(new Error('Export cancelled.'));
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      signal?.removeEventListener('abort', onAbort);
      const blob = new Blob(chunks, { type: chosenMime || 'video/webm' });
      cleanup();
      if (blob.size === 0) {
        reject(new Error('Export produced an empty video file. Try selecting Original or 720p quality.'));
        return;
      }
      onProgress(100);
      resolve({ blob, ext });
    };

    recorder.onerror = () => {
      if (finished) return;
      finished = true;
      signal?.removeEventListener('abort', onAbort);
      cleanup();
      reject(new Error('Video encoder failed during export.'));
    };

    video.onended = () => {
      if (!finished && recorder.state !== 'inactive') {
        recorder.stop();
      }
    };

    const scheduleNextFrame = () => {
      if (finished) return;
      if (hasRVFC) {
        rvfcId = (video as HTMLVideoElement & {
          requestVideoFrameCallback: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
        }).requestVideoFrameCallback((_now, meta) => {
          renderFrame(meta?.mediaTime);
        });
      } else {
        rafId = requestAnimationFrame(() => renderFrame());
      }
    };

    const renderFrame = (frameMediaTime?: number) => {
      if (finished) return;
      const t = Math.max(
        trimStart,
        typeof frameMediaTime === 'number' && Number.isFinite(frameMediaTime)
          ? frameMediaTime
          : video.currentTime,
      );

      // Skip cut ranges during export
      if (edit.cutRanges.length > 0) {
        const cut = findCutRangeAt(edit, t);
        if (cut && Math.abs(lastCutJump - cut.end) > 0.05) {
          lastCutJump = cut.end;
          const target = Math.min(trimEnd, cut.end + 0.02);
          video.currentTime = target;
          if (musicEl && musicEl.duration > 0) {
            musicEl.currentTime = edit.musicLoop ? (target - trimStart) % musicEl.duration : target - trimStart;
          }
          scheduleNextFrame();
          return;
        }
      }

      // Smooth music fade envelope
      if (musicGain && audioCtx) {
        const musicFade = computeFadeOpacity(t, trimStart, trimEnd, edit.musicFadeInSec, edit.musicFadeOutSec);
        musicGain.gain.setTargetAtTime(
          Math.max(0, Math.min(1.5, edit.musicVolume)) * musicFade,
          audioCtx.currentTime,
          0.04,
        );
      }

      drawVideoFrame(t);
      pushFrame();
      onProgress(Math.min(99, Math.round(((t - trimStart) / clipSpan) * 100)));

      if (video.ended || t >= trimEnd - 0.03) {
        cancelFrameLoop();
        if (recorder.state !== 'inactive') recorder.stop();
        return;
      }
      scheduleNextFrame();
    };

    // Paint initial frame & show immediate progress before starting playback
    drawVideoFrame(trimStart);
    onProgress(1);
    recorder.start(1000);
    pushFrame();
    if (musicEl) {
      musicEl.currentTime = 0;
      musicEl.play().catch(() => {});
    }
    video
      .play()
      .then(() => {
        scheduleNextFrame();
      })
      .catch(() => {
        // Retry muted if browser autoplay policy blocked unmuted element play
        video.muted = true;
        video
          .play()
          .then(() => {
            scheduleNextFrame();
          })
          .catch((err2) => {
            if (finished) return;
            finished = true;
            signal?.removeEventListener('abort', onAbort);
            if (recorder.state !== 'inactive') recorder.stop();
            cleanup();
            reject(err2 instanceof Error ? err2 : new Error('Playback blocked during export.'));
          });
      });
  });
}

async function loadVideoElement(url: string, speed: number): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  if (/^https?:\/\//i.test(url)) {
    video.crossOrigin = 'anonymous';
  }
  video.preload = 'auto';
  video.src = url;
  video.playsInline = true;
  video.muted = false;
  video.playbackRate = speed > 0 ? speed : 1;

  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('Timed out loading a video clip for export.'));
    }, 15000);
    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      resolve();
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('Could not load one of the video clips for export.'));
    };
  });
  return video;
}

async function exportMultiClipVideo(options: {
  clips: ExportClipSource[];
  segments: CaptionSegment[];
  style: CaptionStyle;
  edit: VideoEditConfig;
  musicUrl?: string | null;
  onProgress: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; ext: string }> {
  const { clips, segments, style, edit, musicUrl, onProgress, signal } = options;
  const speed = edit.speed && edit.speed > 0 ? edit.speed : 1;

  // Load first clip metadata to establish unified canvas output dimensions
  const firstVideo = await loadVideoElement(clips[0].url, speed);
  const baseW = firstVideo.videoWidth || 1280;
  const baseH = firstVideo.videoHeight || 720;
  const exportQuality = edit.exportQuality || (edit.upscaleExport ? '1080p' : 'original');
  const { width, height } = getOutputDimensions(baseW, baseH, edit.aspectRatio, exportQuality);
  const enh = getEffectiveEnhance(edit);

  const estTotalDur = Math.max(
    0.5,
    clips.reduce((acc, c) => acc + Math.max(0.2, c.durationSec || 5), 0),
  );

  // Preload image overlays
  const overlayImages = new Map<string, HTMLImageElement>();
  await Promise.all(
    edit.overlays
      .filter((o) => o.kind === 'image')
      .map(
        (ov) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => {
              overlayImages.set(ov.id, img);
              resolve();
            };
            img.onerror = () => resolve();
            img.src = ov.content;
          }),
      ),
  );

  let musicEl: HTMLAudioElement | null = null;
  if (musicUrl) {
    musicEl = document.createElement('audio');
    musicEl.src = musicUrl;
    musicEl.crossOrigin = 'anonymous';
    musicEl.loop = Boolean(edit.musicLoop);
    musicEl.playbackRate = speed;
    await new Promise<void>((resolve) => {
      musicEl!.onloadedmetadata = () => resolve();
      musicEl!.onerror = () => {
        musicEl = null;
        resolve();
      };
    });
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const sharpenCanvas = enh.sharpness > 8 ? document.createElement('canvas') : null;
  if (sharpenCanvas) {
    sharpenCanvas.width = width;
    sharpenCanvas.height = height;
  }
  const sharpenCtx = sharpenCanvas ? sharpenCanvas.getContext('2d') : null;
  if (sharpenCtx) {
    sharpenCtx.imageSmoothingEnabled = true;
    sharpenCtx.imageSmoothingQuality = 'high';
  }

  const probeStream = canvas.captureStream(0);
  const probeTrack = probeStream.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined;
  const supportsManualPush = typeof probeTrack?.requestFrame === 'function';
  let canvasStream: MediaStream;
  let pushFrame: () => void;
  if (supportsManualPush && probeTrack?.requestFrame) {
    canvasStream = probeStream;
    pushFrame = () => {
      try {
        probeTrack.requestFrame?.();
      } catch {
        // ignore
      }
    };
  } else {
    probeStream.getTracks().forEach((tr) => tr.stop());
    canvasStream = canvas.captureStream(30);
    pushFrame = () => {};
  }

  let audioCtx: AudioContext | null = null;
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  let origGain: GainNode | null = null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => {});
    }
    audioDest = audioCtx.createMediaStreamDestination();
    origGain = audioCtx.createGain();
    origGain.gain.value = edit.mutedOriginal ? 0 : Math.max(0, Math.min(1.5, edit.originalVolume));
    origGain.connect(audioDest);

    if (musicEl) {
      const musicSource = audioCtx.createMediaElementSource(musicEl);
      const musicGain = audioCtx.createGain();
      musicGain.gain.value = Math.max(0, Math.min(1.5, edit.musicVolume));
      musicSource.connect(musicGain);
      musicGain.connect(audioDest);
    }

    audioDest.stream.getAudioTracks().forEach((track) => canvasStream.addTrack(track));
  } catch {
    // Silent fallback if audio routing unavailable
  }

  const mimeCandidates = [
    'video/mp4;codecs=avc1.640028,mp4a.40.2',
    'video/mp4;codecs=avc1.4d0028,mp4a.40.2',
    'video/mp4;codecs=avc1.42e028,mp4a.40.2',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ];
  const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const ext = chosenMime.includes('mp4') ? 'mp4' : 'webm';
  const videoBitsPerSecond = getVideoBitrateForQuality(exportQuality, width, height);

  let recorder: MediaRecorder;
  try {
    recorder = chosenMime
      ? new MediaRecorder(canvasStream, { mimeType: chosenMime, videoBitsPerSecond })
      : new MediaRecorder(canvasStream, { videoBitsPerSecond });
  } catch {
    recorder = chosenMime
      ? new MediaRecorder(canvasStream, { mimeType: chosenMime })
      : new MediaRecorder(canvasStream);
  }

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  let aborted = false;
  const activeVideos: HTMLVideoElement[] = [firstVideo];
  const onAbort = () => {
    aborted = true;
    activeVideos.forEach((v) => v.pause());
    if (recorder.state !== 'inactive') recorder.stop();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  const filterCss = buildFilterCss(edit, { skipSharpenUrl: true });
  const dstRatio = width / height;
  const hasWm = Boolean(
    (edit.watermarkStrokes && edit.watermarkStrokes.length > 0) ||
      (edit.watermarkRegions && edit.watermarkRegions.length > 0),
  );

  const drawFrame = (video: HTMLVideoElement, globalT: number) => {
    const srcW = video.videoWidth || baseW;
    const srcH = video.videoHeight || baseH;
    const srcRatio = srcW / srcH;

    let drawW = width;
    let drawH = height;
    if (edit.fitMode === 'cover') {
      if (srcRatio > dstRatio) {
        drawH = height;
        drawW = height * srcRatio;
      } else {
        drawW = width;
        drawH = width / srcRatio;
      }
    } else {
      if (srcRatio > dstRatio) {
        drawW = width;
        drawH = width / srcRatio;
      } else {
        drawH = height;
        drawW = height * srcRatio;
      }
    }

    const snappedW = Math.round(drawW);
    const snappedH = Math.round(drawH);
    const snappedX = Math.round((width - snappedW) / 2);
    const snappedY = Math.round((height - snappedH) / 2);

    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);

    const progress = Math.max(0, Math.min(1, globalT / estTotalDur));
    const motion = getMotionTransform(edit.motion, progress, globalT);
    const isIdentityTransform =
      edit.rotation === 0 && !edit.flipH && !edit.flipV && edit.motion === 'none';

    ctx.filter = filterCss;
    if (isIdentityTransform) {
      ctx.drawImage(video, snappedX, snappedY, snappedW, snappedH);
    } else {
      const sx = (edit.flipH ? -1 : 1) * motion.scale;
      const sy = (edit.flipV ? -1 : 1) * motion.scale;
      ctx.translate(
        width / 2 + (motion.translateX / 100) * width,
        height / 2 + (motion.translateY / 100) * height,
      );
      ctx.rotate((edit.rotation * Math.PI) / 180);
      ctx.scale(sx, sy);
      ctx.drawImage(video, -snappedW / 2, -snappedH / 2, snappedW, snappedH);
    }
    ctx.restore();

    if (enh.sharpness > 8 && sharpenCanvas && sharpenCtx) {
      sharpenCtx.clearRect(0, 0, width, height);
      sharpenCtx.drawImage(canvas, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = Math.min(0.24, (enh.sharpness / 100) * 0.2);
      ctx.filter = `contrast(${(1.12 + (enh.sharpness / 100) * 0.28).toFixed(2)})`;
      ctx.drawImage(sharpenCanvas, 0, 0);
      ctx.restore();
    }

    if (hasWm) {
      applyWatermarkRemovalToCanvas(
        ctx,
        width,
        height,
        snappedX,
        snappedY,
        snappedW,
        snappedH,
        edit.watermarkRegions,
        'inpaint',
        85,
        edit.watermarkStrokes,
      );
    }

    if (edit.vignette > 0) {
      const innerR = Math.min(width, height) * Math.max(0.22, 0.52 - edit.vignette * 0.0028);
      const outerR = Math.hypot(width, height) * 0.56;
      const grad = ctx.createRadialGradient(width / 2, height / 2, innerR, width / 2, height / 2, outerR);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.86, edit.vignette / 105).toFixed(2)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    if (edit.overlays.length > 0) {
      drawOverlaysOnCanvas(ctx, width, height, edit.overlays, overlayImages, globalT);
    }

    const activeSeg = segments.find((s) => globalT >= s.start && globalT <= s.end);
    if (activeSeg) {
      drawCaptionOnCanvas(ctx, width, height, activeSeg, globalT, style);
    }

    const fadeOpacity = computeFadeOpacity(globalT, 0, estTotalDur, edit.fadeInSec, edit.fadeOutSec);
    if (fadeOpacity < 0.99) {
      ctx.fillStyle = `rgba(0,0,0,${Math.max(0, Math.min(1, 1 - fadeOpacity)).toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
    }
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: chosenMime || 'video/webm' }));
    };
    recorder.onerror = () => reject(new Error('Video encoder failed during multi-clip export.'));
  });

  onProgress(1);
  recorder.start(1000);
  if (musicEl) {
    musicEl.currentTime = 0;
    musicEl.play().catch(() => {});
  }

  let globalCursor = 0;
  try {
    for (let i = 0; i < clips.length; i++) {
      if (aborted) throw new Error('Export cancelled.');
      const spec = clips[i];
      const video = i === 0 ? firstVideo : await loadVideoElement(spec.url, speed);
      if (i > 0) activeVideos.push(video);

      const fullDur = Math.max(0.2, video.duration || spec.durationSec || 1);
      const localStart = Math.max(0, Math.min(fullDur - 0.1, spec.trimStartSec || 0));
      const localEnd = spec.trimEndSec && spec.trimEndSec > localStart ? Math.min(fullDur, spec.trimEndSec) : fullDur;
      const clipSpan = Math.max(0.1, localEnd - localStart);

      let sourceNode: MediaElementAudioSourceNode | null = null;
      if (audioCtx && origGain) {
        try {
          sourceNode = audioCtx.createMediaElementSource(video);
          sourceNode.connect(origGain);
        } catch {
          sourceNode = null;
        }
      }

      if (Math.abs(video.currentTime - localStart) > 0.05) {
        video.currentTime = localStart;
        await new Promise<void>((res) => {
          video.addEventListener('seeked', () => res(), { once: true });
          setTimeout(res, 400);
        });
      }

      drawFrame(video, globalCursor);
      pushFrame();

      await new Promise<void>((resolveClip, rejectClip) => {
        const hasRVFC = typeof (video as HTMLVideoElement & {
          requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
          cancelVideoFrameCallback?: (handle: number) => void;
        }).requestVideoFrameCallback === 'function';
        let rafId = 0;
        let rvfcId = 0;
        let done = false;

        const stopLoop = () => {
          cancelAnimationFrame(rafId);
          if (hasRVFC && rvfcId) {
            try {
              (video as HTMLVideoElement & { cancelVideoFrameCallback?: (h: number) => void })
                .cancelVideoFrameCallback?.(rvfcId);
            } catch {
              // ignore
            }
            rvfcId = 0;
          }
        };

        const finishClip = () => {
          if (done) return;
          done = true;
          stopLoop();
          video.pause();
          resolveClip();
        };

        video.onended = finishClip;

        const scheduleNext = () => {
          if (done) return;
          if (hasRVFC) {
            rvfcId = (video as HTMLVideoElement & {
              requestVideoFrameCallback: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
            }).requestVideoFrameCallback((_now, meta) => {
              tick(meta?.mediaTime);
            });
          } else {
            rafId = requestAnimationFrame(() => tick());
          }
        };

        const tick = (mediaTime?: number) => {
          if (done) return;
          if (aborted) {
            done = true;
            stopLoop();
            video.pause();
            rejectClip(new Error('Export cancelled.'));
            return;
          }
          const t = typeof mediaTime === 'number' && Number.isFinite(mediaTime) ? mediaTime : video.currentTime;
          const globalT = globalCursor + Math.max(0, t - localStart);
          drawFrame(video, globalT);
          pushFrame();
          onProgress(Math.min(99, Math.round((globalT / estTotalDur) * 100)));
          if (video.ended || t >= localEnd - 0.03) {
            finishClip();
            return;
          }
          scheduleNext();
        };

        video
          .play()
          .then(() => scheduleNext())
          .catch(() => {
            video.muted = true;
            video
              .play()
              .then(() => scheduleNext())
              .catch(() => finishClip());
          });
      });

      if (sourceNode) {
        try {
          sourceNode.disconnect();
        } catch {
          // ignore
        }
      }
      video.removeAttribute('src');
      video.load();
      globalCursor += clipSpan;
    }

    if (recorder.state !== 'inactive') recorder.stop();
    const blob = await stopPromise;
    if (blob.size === 0) {
      throw new Error('Export produced an empty video file. Try selecting Original or 720p quality.');
    }
    onProgress(100);
    return { blob, ext };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    activeVideos.forEach((v) => {
      v.pause();
      v.removeAttribute('src');
      v.load();
    });
    if (musicEl) {
      musicEl.pause();
      musicEl.removeAttribute('src');
      musicEl.load();
    }
    canvasStream.getTracks().forEach((t) => t.stop());
    if (audioCtx) audioCtx.close().catch(() => {});
  }
}
