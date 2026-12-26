export interface WordTiming {
  word: string;
  start: number;
  end: number;
}

export interface CaptionSegment {
  id: string;
  start: number;
  end: number;
  text: string;
  speaker?: string;
  words: WordTiming[];
}

export type CaptionCase = 'natural' | 'upper' | 'title' | 'lower';
export type CaptionLineMode = 'uniline' | 'multiline';
export type CaptionFontFamily = 'bricolage' | 'dm-sans' | 'poppins' | 'anton' | 'oswald' | 'mono';
export type CaptionAnimation =
  | 'none'
  | 'pop'
  | 'bounce'
  | 'word-box'
  | 'karaoke-fill'
  | 'underline'
  | 'typewriter'
  | 'blur-in'
  | 'slide'
  | 'flip'
  | 'tilt'
  | 'glow';
export type CaptionStyleCategory = 'all' | 'trending' | 'kinetic' | 'boxed' | 'neon' | 'minimal';
export type TranscriptionMode = 'fast' | 'precision';
export type ScriptMode = 'native' | 'hinglish' | 'tanglish' | 'manglish' | 'banglish' | 'tenglish' | 'romanized';
export type ThemeMode = 'dark' | 'light';

export interface CaptionStyle {
  presetId: string;
  category: Exclude<CaptionStyleCategory, 'all'>;
  fontFamily: CaptionFontFamily;
  fontSize: number;
  positionY: number;
  textCase: CaptionCase;
  textColor: string;
  highlightColor: string;
  gradientEndColor?: string;
  useGradientHighlight?: boolean;
  backgroundColor: string;
  bgOpacity: number;
  bgRadius: number;
  showBackground: boolean;
  highlightActiveWord: boolean;
  dimInactive: boolean;
  textShadow: boolean;
  strokeWidth: number;
  outlineColor: string;
  letterSpacing: number;
  lineHeight: number;
  maxWidthPct: number;
  animation: CaptionAnimation;
  wordBoxColor?: string;
  lineMode?: CaptionLineMode;
}

export type AspectRatioPreset = 'original' | '9:16' | '4:5' | '1:1' | '16:9';
export type VideoFitMode = 'contain' | 'cover';
export type VideoMotionEffect = 'none' | 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right' | 'pulse';
export type VideoFilterPreset =
  | 'none'
  | 'vivid'
  | 'warm-film'
  | 'moody'
  | 'crisp'
  | 'vintage'
  | 'bw'
  | 'cool';
export type VideoEnhancePreset = 'none' | 'auto' | 'crisp-hd' | 'portrait' | 'low-light' | 'vivid-pop';
export type ExportQuality = 'original' | '720p' | '1080p' | '1440p' | '2160p';
export type WatermarkRemoveMethod = 'inpaint' | 'blur';

export interface WatermarkRegion {
  id: string;
  x: number; // 0..100 % of frame width
  y: number; // 0..100 % of frame height
  w: number; // 2..100 % of frame width
  h: number; // 2..100 % of frame height
}

export interface WatermarkStrokePoint {
  x: number; // 0..1 normalized frame X
  y: number; // 0..1 normalized frame Y
}

export interface WatermarkStroke {
  id: string;
  size: number; // circle brush diameter as % of min(frameW, frameH), e.g. 2..28
  points: WatermarkStrokePoint[];
}

export interface CutRange {
  id: string;
  start: number;
  end: number;
}

export interface OverlayItem {
  id: string;
  kind: 'text' | 'sticker' | 'image';
  content: string;
  x: number; // 0..100 %
  y: number; // 0..100 %
  scale: number; // 0.3..3
  rotation: number; // -180..180 deg
  opacity: number; // 0.1..1
  startSec: number;
  endSec: number; // 0 means full duration
  color?: string;
  bgColor?: string;
  fontFamily?: CaptionFontFamily;
  bold?: boolean;
}

export interface VideoEditConfig {
  trimStartSec: number;
  trimEndSec: number; // 0 means end of video
  cutRanges: CutRange[];
  aspectRatio: AspectRatioPreset;
  fitMode: VideoFitMode;
  speed: number;
  rotation: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  motion: VideoMotionEffect;
  fadeInSec: number;
  fadeOutSec: number;
  // Color & looks
  filterPreset: VideoFilterPreset;
  brightness: number; // 50..150
  contrast: number; // 50..150
  saturation: number; // 0..200
  temperature: number; // -50..50
  fade: number; // 0..40
  vignette: number; // 0..100
  // Audio mix
  mutedOriginal: boolean;
  originalVolume: number; // 0..1.5
  voiceClean: boolean;
  musicVolume: number; // 0..1.5
  musicFileName?: string;
  musicFadeInSec: number;
  musicFadeOutSec: number;
  musicLoop: boolean;
  // Video Enhancer
  enhancePreset?: VideoEnhancePreset;
  enhanceStrength?: number; // 0..100
  sharpness?: number; // 0..100
  clarity?: number; // 0..100
  denoise?: number; // 0..100
  lowLightBoost?: number; // 0..100
  vibrance?: number; // 0..100
  upscaleExport?: boolean;
  exportQuality?: ExportQuality;
  // Watermark Remover (circular brush mask + crisp Telea & patch-texture synthesis)
  watermarkRegions?: WatermarkRegion[];
  watermarkStrokes?: WatermarkStroke[];
  watermarkBrushSize?: number; // 2..24 (% of frame short side)
  watermarkMethod?: WatermarkRemoveMethod;
  watermarkStrength?: number; // 10..100
  // Overlays
  overlays: OverlayItem[];
}

export interface TimelineClip {
  id: string;
  fileName: string;
  durationSec: number;
  thumbnailDataUrl?: string;
  aspectRatio?: number;
  width?: number;
  height?: number;
  trimStartSec?: number;
  trimEndSec?: number; // 0 means end of clip
}

export interface CaptionProject {
  id: string;
  title: string;
  fileName: string;
  mediaKind: 'video' | 'audio' | 'image';
  durationSec: number;
  language: string;
  scriptMode?: ScriptMode;
  summary: string;
  mode: TranscriptionMode;
  processingMs?: number;
  createdAt: string;
  updatedAt: string;
  isSaved?: boolean;
  thumbnailDataUrl?: string;
  aspectRatio?: number;
  status?: 'setup' | 'processing' | 'ready';
  segments: CaptionSegment[];
  style: CaptionStyle;
  edit?: VideoEditConfig;
  waveform?: number[];
  clips?: TimelineClip[];
}

export interface AppSettings {
  theme: ThemeMode;
  defaultMode: TranscriptionMode;
  defaultLanguage: string;
  defaultScriptMode: ScriptMode;
  defaultMaxWords: number;
  defaultIncludeSpeakers: boolean;
  defaultPresetId: string;
}

export type AppView = 'home' | 'edits' | 'creations' | 'settings' | 'exports';
export type StudioInspectorTab = 'captions' | 'enhance' | 'watermark' | 'export';
export type CaptionSheetTab = 'language' | 'style';
export type MobileStudioTab = 'preview' | 'captions' | 'style' | 'export';

export type ExportJobStatus = 'processing' | 'ready' | 'error' | 'cancelled';

export interface ExportJob {
  id: string;
  projectId: string;
  title: string;
  fileName: string;
  mediaKind: 'video' | 'image';
  mimeType: string;
  ext: string;
  status: ExportJobStatus;
  progress: number;
  statusLabel: string;
  width: number;
  height: number;
  qualityLabel: string;
  durationSec?: number;
  sizeBytes?: number;
  blobUrl?: string;
  blob?: Blob;
  thumbnailDataUrl?: string;
  captionText?: string;
  errorMessage?: string;
  createdAt: string;
}

export type SocialPlatformId =
  | 'youtube'
  | 'instagram'
  | 'tiktok'
  | 'x'
  | 'facebook'
  | 'linkedin'
  | 'threads'
  | 'whatsapp'
  | 'telegram'
  | 'pinterest';

export interface ConnectedSocialLink {
  platformId: SocialPlatformId;
  handle: string;
  url: string;
  updatedAt: string;
}
