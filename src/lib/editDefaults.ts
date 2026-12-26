import type {
  AspectRatioPreset,
  ExportQuality,
  VideoEditConfig,
  VideoEnhancePreset,
  VideoFilterPreset,
  VideoMotionEffect,
} from '../types/captions';

export const DEFAULT_VIDEO_EDIT_CONFIG: VideoEditConfig = {
  trimStartSec: 0,
  trimEndSec: 0,
  cutRanges: [],
  aspectRatio: 'original',
  fitMode: 'contain',
  speed: 1,
  rotation: 0,
  flipH: false,
  flipV: false,
  motion: 'none',
  fadeInSec: 0,
  fadeOutSec: 0,
  filterPreset: 'none',
  brightness: 100,
  contrast: 100,
  saturation: 100,
  temperature: 0,
  fade: 0,
  vignette: 0,
  mutedOriginal: false,
  originalVolume: 1,
  voiceClean: false,
  musicVolume: 0.55,
  musicFadeInSec: 0.4,
  musicFadeOutSec: 0.8,
  musicLoop: true,
  enhancePreset: 'none',
  enhanceStrength: 100,
  sharpness: 0,
  clarity: 0,
  denoise: 0,
  lowLightBoost: 0,
  vibrance: 0,
  upscaleExport: false,
  exportQuality: 'original',
  watermarkRegions: [],
  watermarkStrokes: [],
  watermarkBrushSize: 7,
  watermarkMethod: 'inpaint',
  watermarkStrength: 75,
  overlays: [],
};

export function normalizeEditConfig(edit?: Partial<VideoEditConfig>): VideoEditConfig {
  return {
    ...DEFAULT_VIDEO_EDIT_CONFIG,
    ...(edit || {}),
    cutRanges: Array.isArray(edit?.cutRanges) ? edit.cutRanges : [],
    watermarkRegions: Array.isArray(edit?.watermarkRegions) ? edit.watermarkRegions : [],
    watermarkStrokes: Array.isArray(edit?.watermarkStrokes) ? edit.watermarkStrokes : [],
    watermarkBrushSize:
      typeof edit?.watermarkBrushSize === 'number' && Number.isFinite(edit.watermarkBrushSize)
        ? Math.max(2, Math.min(28, edit.watermarkBrushSize))
        : 7,
    watermarkMethod: edit?.watermarkMethod === 'blur' ? 'blur' : 'inpaint',
    watermarkStrength:
      typeof edit?.watermarkStrength === 'number' && Number.isFinite(edit.watermarkStrength)
        ? Math.max(10, Math.min(100, edit.watermarkStrength))
        : 75,
    overlays: Array.isArray(edit?.overlays) ? edit.overlays : [],
  };
}

export const ASPECT_RATIO_OPTIONS: Array<{
  id: AspectRatioPreset;
  label: string;
  hint: string;
  ratio?: number;
}> = [
  { id: 'original', label: 'Auto', hint: 'Source' },
  { id: '9:16', label: '9:16', hint: 'Reels', ratio: 9 / 16 },
  { id: '4:5', label: '4:5', hint: 'Feed', ratio: 4 / 5 },
  { id: '1:1', label: '1:1', hint: 'Square', ratio: 1 },
  { id: '16:9', label: '16:9', hint: 'YouTube', ratio: 16 / 9 },
];

export const MOTION_OPTIONS: Array<{ id: VideoMotionEffect; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'zoom-in', label: 'Zoom In' },
  { id: 'zoom-out', label: 'Zoom Out' },
  { id: 'pan-left', label: 'Pan Left' },
  { id: 'pan-right', label: 'Pan Right' },
  { id: 'pulse', label: 'Beat Pulse' },
];

export interface FilterPresetMeta {
  id: VideoFilterPreset;
  label: string;
  swatch: string;
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  fade: number;
  vignette: number;
}

export const FILTER_PRESETS: FilterPresetMeta[] = [
  {
    id: 'none',
    label: 'Original',
    swatch: 'linear-gradient(135deg, #cbd5e1, #94a3b8)',
    brightness: 100,
    contrast: 100,
    saturation: 100,
    temperature: 0,
    fade: 0,
    vignette: 0,
  },
  {
    id: 'vivid',
    label: 'Vivid',
    swatch: 'linear-gradient(135deg, #f43f5e, #3b82f6)',
    brightness: 104,
    contrast: 112,
    saturation: 138,
    temperature: 6,
    fade: 0,
    vignette: 10,
  },
  {
    id: 'warm-film',
    label: 'Warm Film',
    swatch: 'linear-gradient(135deg, #f59e0b, #b45309)',
    brightness: 102,
    contrast: 108,
    saturation: 112,
    temperature: 26,
    fade: 12,
    vignette: 24,
  },
  {
    id: 'moody',
    label: 'Moody',
    swatch: 'linear-gradient(135deg, #334155, #0f172a)',
    brightness: 92,
    contrast: 122,
    saturation: 78,
    temperature: -12,
    fade: 8,
    vignette: 42,
  },
  {
    id: 'crisp',
    label: 'Crisp',
    swatch: 'linear-gradient(135deg, #38bdf8, #818cf8)',
    brightness: 106,
    contrast: 118,
    saturation: 108,
    temperature: -8,
    fade: 0,
    vignette: 8,
  },
  {
    id: 'vintage',
    label: 'Vintage',
    swatch: 'linear-gradient(135deg, #d6b98c, #7c6244)',
    brightness: 98,
    contrast: 94,
    saturation: 76,
    temperature: 28,
    fade: 24,
    vignette: 34,
  },
  {
    id: 'bw',
    label: 'B&W',
    swatch: 'linear-gradient(135deg, #e5e7eb, #111827)',
    brightness: 102,
    contrast: 124,
    saturation: 0,
    temperature: 0,
    fade: 6,
    vignette: 26,
  },
  {
    id: 'cool',
    label: 'Cool Neon',
    swatch: 'linear-gradient(135deg, #06b6d4, #7c3aed)',
    brightness: 100,
    contrast: 114,
    saturation: 122,
    temperature: -28,
    fade: 4,
    vignette: 20,
  },
];

export const STICKER_EMOJIS = [
  '🔥', '✨', '💯', '🚀', '❤️', '😂',
  '👏', '⚡', '🎯', '👀', '💎', '🎬',
  '🎧', '📌', '✅', '⭐', '💥', '🙏',
];

export interface EnhancePresetMeta {
  id: VideoEnhancePreset;
  label: string;
  swatch: string;
  sharpness: number;
  clarity: number;
  denoise: number;
  lowLightBoost: number;
  vibrance: number;
}

export const ENHANCE_PRESETS: EnhancePresetMeta[] = [
  {
    id: 'none',
    label: 'Off',
    swatch: 'linear-gradient(135deg, #cbd5e1, #94a3b8)',
    sharpness: 0,
    clarity: 0,
    denoise: 0,
    lowLightBoost: 0,
    vibrance: 0,
  },
  {
    id: 'auto',
    label: 'Auto HD',
    swatch: 'linear-gradient(135deg, #7c3aed, #06b6d4)',
    sharpness: 48,
    clarity: 32,
    denoise: 16,
    lowLightBoost: 22,
    vibrance: 24,
  },
  {
    id: 'crisp-hd',
    label: 'Ultra Crisp',
    swatch: 'linear-gradient(135deg, #0ea5e9, #4f46e5)',
    sharpness: 82,
    clarity: 48,
    denoise: 10,
    lowLightBoost: 8,
    vibrance: 16,
  },
  {
    id: 'low-light',
    label: 'Low Light',
    swatch: 'linear-gradient(135deg, #f59e0b, #6366f1)',
    sharpness: 32,
    clarity: 24,
    denoise: 42,
    lowLightBoost: 68,
    vibrance: 18,
  },
  {
    id: 'portrait',
    label: 'Portrait',
    swatch: 'linear-gradient(135deg, #ec4899, #8b5cf6)',
    sharpness: 36,
    clarity: 16,
    denoise: 46,
    lowLightBoost: 24,
    vibrance: 22,
  },
  {
    id: 'vivid-pop',
    label: 'Vivid Pop',
    swatch: 'linear-gradient(135deg, #f43f5e, #06b6d4)',
    sharpness: 58,
    clarity: 42,
    denoise: 8,
    lowLightBoost: 12,
    vibrance: 62,
  },
];

export function getEffectiveEnhance(edit: VideoEditConfig) {
  const strength = Math.max(0, Math.min(100, edit.enhanceStrength ?? 100)) / 100;
  return {
    sharpness: (edit.sharpness ?? 0) * strength,
    clarity: (edit.clarity ?? 0) * strength,
    denoise: (edit.denoise ?? 0) * strength,
    lowLightBoost: (edit.lowLightBoost ?? 0) * strength,
    vibrance: (edit.vibrance ?? 0) * strength,
  };
}

export function buildSharpenKernelMatrix(sharpness: number): string {
  const a = Math.max(0, Math.min(1.6, (sharpness / 100) * 1.15));
  const center = (1 + 4 * a).toFixed(3);
  const edge = (-a).toFixed(3);
  return `0 ${edge} 0 ${edge} ${center} ${edge} 0 ${edge} 0`;
}

export function buildFilterCss(edit: VideoEditConfig, options?: { skipSharpenUrl?: boolean; sharpenFilterId?: string }): string {
  const enh = getEffectiveEnhance(edit);
  const b = Math.max(
    0.3,
    edit.brightness / 100 + edit.fade * 0.0025 + enh.lowLightBoost * 0.0036,
  );
  const c = Math.max(
    0.3,
    edit.contrast / 100 - edit.fade * 0.005 + enh.clarity * 0.0028 - enh.lowLightBoost * 0.0006,
  );
  const s = Math.max(0, edit.saturation / 100 + enh.vibrance * 0.0046);
  const temp = edit.temperature;
  const sepia = temp > 0 ? (temp / 50) * 0.34 : 0;
  const hueRotate = temp < 0 ? (temp / 50) * 18 : 0;
  const denoiseBlur = enh.denoise > 12 ? (enh.denoise / 100) * 0.55 : 0;

  const parts: string[] = [];
  if (!options?.skipSharpenUrl && enh.sharpness > 4 && options?.sharpenFilterId) {
    parts.push(`url(#${options.sharpenFilterId})`);
  }
  if (Math.abs(b - 1) > 0.004) parts.push(`brightness(${b.toFixed(3)})`);
  if (Math.abs(c - 1) > 0.004) parts.push(`contrast(${c.toFixed(3)})`);
  if (Math.abs(s - 1) > 0.004) parts.push(`saturate(${s.toFixed(3)})`);
  if (denoiseBlur > 0.05) parts.push(`blur(${denoiseBlur.toFixed(2)}px)`);
  if (sepia > 0.005) parts.push(`sepia(${sepia.toFixed(3)})`);
  if (Math.abs(hueRotate) > 0.3) parts.push(`hue-rotate(${hueRotate.toFixed(1)}deg)`);
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function getMotionTransform(
  motion: VideoMotionEffect,
  progress: number,
  timeSec: number,
): { scale: number; translateX: number; translateY: number } {
  const p = Math.max(0, Math.min(1, progress));
  switch (motion) {
    case 'zoom-in':
      return { scale: 1 + p * 0.16, translateX: 0, translateY: 0 };
    case 'zoom-out':
      return { scale: 1.16 - p * 0.16, translateX: 0, translateY: 0 };
    case 'pan-left':
      return { scale: 1.12, translateX: (0.5 - p) * 5, translateY: 0 };
    case 'pan-right':
      return { scale: 1.12, translateX: (p - 0.5) * 5, translateY: 0 };
    case 'pulse':
      return { scale: 1 + Math.abs(Math.sin(timeSec * 3.14)) * 0.045, translateX: 0, translateY: 0 };
    default:
      return { scale: 1, translateX: 0, translateY: 0 };
  }
}

export function computeFadeOpacity(
  timeSec: number,
  startSec: number,
  endSec: number,
  fadeInSec: number,
  fadeOutSec: number,
): number {
  let opacity = 1;
  if (fadeInSec > 0.05 && timeSec - startSec < fadeInSec) {
    opacity = Math.min(opacity, Math.max(0, (timeSec - startSec) / fadeInSec));
  }
  if (fadeOutSec > 0.05 && endSec - timeSec < fadeOutSec) {
    opacity = Math.min(opacity, Math.max(0, (endSec - timeSec) / fadeOutSec));
  }
  return opacity;
}

export function findCutRangeAt(edit: VideoEditConfig, timeSec: number) {
  return edit.cutRanges.find((r) => timeSec >= r.start && timeSec < r.end) || null;
}

export const VIDEO_QUALITY_OPTIONS: Array<{ id: ExportQuality; label: string; hint: string }> = [
  { id: 'original', label: 'Original', hint: 'Source' },
  { id: '720p', label: '720p', hint: 'HD' },
  { id: '1080p', label: '1080p', hint: 'Full HD' },
  { id: '1440p', label: '1440p', hint: '2K' },
];

export const IMAGE_QUALITY_OPTIONS: Array<{ id: ExportQuality; label: string; hint: string }> = [
  { id: 'original', label: 'Original', hint: 'Source' },
  { id: '720p', label: '720p', hint: 'HD' },
  { id: '1080p', label: '1080p', hint: 'Full HD' },
  { id: '1440p', label: '2K', hint: 'QHD' },
  { id: '2160p', label: '4K', hint: 'UHD' },
];

const QUALITY_LONG_SIDE: Record<Exclude<ExportQuality, 'original'>, number> = {
  '720p': 1280,
  '1080p': 1920,
  '1440p': 2560,
  '2160p': 3840,
};

export function getVideoBitrateForQuality(
  quality: ExportQuality = 'original',
  width?: number,
  height?: number,
): number {
  if (width && height && width > 0 && height > 0) {
    const px = width * height;
    const bppFactor = quality === '720p' ? 0.28 : quality === '1080p' ? 0.30 : quality === '1440p' ? 0.28 : 0.32;
    const scaled = Math.round(px * 30 * bppFactor);
    return Math.max(8_000_000, Math.min(42_000_000, scaled));
  }
  switch (quality) {
    case '720p':
      return 9_000_000;
    case '1080p':
      return 18_000_000;
    case '1440p':
      return 28_000_000;
    case '2160p':
      return 42_000_000;
    default:
      return 16_000_000;
  }
}

export function getOutputDimensions(
  srcWidth: number,
  srcHeight: number,
  aspect: AspectRatioPreset,
  qualityOrUpscale: ExportQuality | boolean = 'original',
): { width: number; height: number } {
  const sw = Math.max(2, srcWidth || 1280);
  const sh = Math.max(2, srcHeight || 720);
  const quality: ExportQuality =
    typeof qualityOrUpscale === 'boolean'
      ? qualityOrUpscale
        ? '1080p'
        : 'original'
      : qualityOrUpscale;

  const targetRatio =
    aspect === 'original'
      ? sw / sh
      : aspect === '9:16'
        ? 9 / 16
        : aspect === '4:5'
          ? 4 / 5
          : aspect === '1:1'
            ? 1
            : 16 / 9;

  if (quality === 'original' && aspect === 'original') {
    return {
      width: Math.round(sw / 2) * 2,
      height: Math.round(sh / 2) * 2,
    };
  }

  const longSide =
    quality === 'original'
      ? Math.max(1080, Math.min(1920, Math.max(sw, sh)))
      : QUALITY_LONG_SIDE[quality];

  if (targetRatio >= 1) {
    const w = Math.max(2, Math.round(longSide / 2) * 2);
    const h = Math.max(2, Math.round(w / targetRatio / 2) * 2);
    return { width: w, height: h };
  }
  const h = Math.max(2, Math.round(longSide / 2) * 2);
  const w = Math.max(2, Math.round((h * targetRatio) / 2) * 2);
  return { width: w, height: h };
}

export function estimateVideoExportBytes(durationSec: number, quality: ExportQuality = 'original'): number {
  const safeDur = Math.max(1, durationSec || 0);
  const videoBps = getVideoBitrateForQuality(quality);
  const audioBps = 128_000;
  return Math.round(((videoBps + audioBps) * safeDur) / 8);
}

export function estimateImageExportBytes(
  width: number,
  height: number,
  mime: 'image/jpeg' | 'image/png',
): number {
  const pixels = Math.max(1, (width || 1280) * (height || 720));
  const bytesPerPixel = mime === 'image/png' ? 1.1 : 0.24;
  return Math.round(pixels * bytesPerPixel);
}

export function formatFileSizeShort(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) {
    return `~${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  const mb = bytes / (1024 * 1024);
  return `~${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

