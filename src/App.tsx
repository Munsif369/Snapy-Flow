import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Loader2,
  Check,
  Undo2,
  Redo2,
  X,
  FileText,
  Bookmark,
  Download,
  Eraser,
  Eye,
  RotateCcw,
} from 'lucide-react';
import type {
  AppSettings,
  AppView,
  CaptionProject,
  CaptionSegment,
  CaptionSheetTab,
  CaptionStyle,
  ExportJob,
  ScriptMode,
  StudioInspectorTab,
  TimelineClip,
  TranscriptionMode,
  VideoEditConfig,
} from './types/captions';
import { CAPTION_PRESETS, DEFAULT_CAPTION_STYLE } from './lib/presets';
import {
  buildFilterCss,
  estimateVideoExportBytes,
  formatFileSizeShort,
  getOutputDimensions,
  normalizeEditConfig,
} from './lib/editDefaults';
import {
  formatBytes,
  formatShortTime,
  mergeChunkSegments,
  prepareChunkedMedia,
  type ChunkedMediaResult,
} from './lib/audioExtractor';
import { loadAppSettings, saveAppSettings } from './lib/storage';
import { buildTxtContent, exportBurnedInVideo, slugifyTitle } from './lib/exporters';
import {
  buildClipTimelineOffsets,
  findClipAtGlobalTime,
  getEffectiveClips,
  moveClipInList,
} from './lib/timeline';
import {
  captureVideoPreview,
  clearVault,
  deleteClipBlob,
  deleteProjectFromVault,
  getActiveProjectId,
  loadAllProjectsFromVault,
  loadClipBlob,
  loadMediaBlob,
  saveClipBlob,
  saveMediaBlob,
  saveProjectToVault,
  setActiveProjectId,
} from './lib/mediaVault';
import { DesktopSidebar, MobileBottomNav, TopAppBar } from './components/AppNavigation';
import { HomeShowcase } from './components/HomeShowcase';
import { EditsImportStage } from './components/EditsImportStage';
import { GenerateCaptionsPanel } from './components/GenerateCaptionsPanel';
import { EditorToolDock } from './components/EditorToolDock';
import { ClipTimelineStrip } from './components/ClipTimelineStrip';
import { VideoStage } from './components/VideoStage';
import {
  ImageEnhancerStage,
  type BatchImageItem,
  type ExportedImagePayload,
} from './components/ImageEnhancerStage';
import { TranscriptPanel } from './components/TranscriptPanel';
import { StylePanel } from './components/StylePanel';
import { EnhancePanel } from './components/EnhancePanel';
import { ExportPanel } from './components/ExportPanel';
import { ExportPage } from './components/ExportPage';
import { CreationsView } from './components/CreationsView';
import { SettingsView } from './components/SettingsView';
import { OfflineIndicator } from './components/PWAControls';

async function snapshotBlobUrl(
  url: string,
  fallbackBlob?: Blob | null,
): Promise<{ url: string; own: boolean }> {
  if (fallbackBlob) {
    return { url: URL.createObjectURL(fallbackBlob), own: true };
  }
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    return { url: URL.createObjectURL(blob), own: true };
  } catch {
    return { url, own: false };
  }
}

async function captureImageThumbnail(file: File): Promise<{ thumbnailDataUrl?: string; aspectRatio?: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const aspectRatio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
        const maxW = 480;
        const scale = Math.min(1, maxW / (img.naturalWidth || 480));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(120, Math.round((img.naturalWidth || 480) * scale));
        canvas.height = Math.max(120, Math.round((img.naturalHeight || 480) * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          URL.revokeObjectURL(url);
          resolve({ thumbnailDataUrl: canvas.toDataURL('image/jpeg', 0.8), aspectRatio });
          return;
        }
      } catch {
        // ignore
      }
      URL.revokeObjectURL(url);
      resolve({});
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({});
    };
    img.src = url;
  });
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadAppSettings());
  const [activeView, setActiveView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    const v = params.get('view');
    if (v === 'edits') return 'edits';
    if (v === 'creations' || v === 'projects' || v === 'saved') return 'creations';
    if (v === 'settings') return 'settings';
    return 'home';
  });

  const [preferredTool, setPreferredTool] = useState<'enhance' | 'captions' | 'watermark'>('captions');
  const preferredToolRef = useRef<'enhance' | 'captions' | 'watermark'>('captions');
  const [savedProjects, setSavedProjects] = useState<CaptionProject[]>([]);
  const [currentProject, setCurrentProject] = useState<CaptionProject | null>(null);
  const [activeMediaFile, setActiveMediaFile] = useState<File | Blob | null>(null);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(settings.defaultPresetId);
  const [justAutoSaved, setJustAutoSaved] = useState(false);

  // Undo / Redo snapshot history
  const [historyPast, setHistoryPast] = useState<CaptionProject[]>([]);
  const [historyFuture, setHistoryFuture] = useState<CaptionProject[]>([]);

  // Caption generation controls
  const [mode, setMode] = useState<TranscriptionMode>(settings.defaultMode);
  const [languageHint, setLanguageHint] = useState<string>(settings.defaultLanguage);
  const [scriptMode, setScriptMode] = useState<ScriptMode>(settings.defaultScriptMode);
  const [maxWordsPerCue, setMaxWordsPerCue] = useState<number>(settings.defaultMaxWords);
  const [includeSpeakers, setIncludeSpeakers] = useState<boolean>(settings.defaultIncludeSpeakers);

  // Processing state
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('Preparing audio');
  const [processingDetail, setProcessingDetail] = useState<string | undefined>(undefined);
  const [processingPct, setProcessingPct] = useState(0);
  const [isAiBusy, setIsAiBusy] = useState(false);
  const [chunkBanner, setChunkBanner] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Playback state
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const globalFileInputRef = useRef<HTMLInputElement | null>(null);
  const latestProjectRef = useRef<CaptionProject | null>(null);
  const preextractedRef = useRef<{ key: string; promise: Promise<ChunkedMediaResult> } | null>(null);
  const saveFlashTimerRef = useRef<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);

  const [activeSheet, setActiveSheet] = useState<StudioInspectorTab | null>(null);
  const [captionSheetTab, setCaptionSheetTab] = useState<CaptionSheetTab>('language');
  const [showTranscriptEditor, setShowTranscriptEditor] = useState(false);
  const [compareEnhance, setCompareEnhance] = useState(false);
  const [compareWatermark, setCompareWatermark] = useState(false);
  const [sourceVideoDims, setSourceVideoDims] = useState<{ width: number; height: number } | null>(null);
  const [isEnhancingExport, setIsEnhancingExport] = useState(false);
  const [enhanceExportPct, setEnhanceExportPct] = useState(0);
  const enhanceAbortRef = useRef<AbortController | null>(null);

  // Non-blocking background export queue (persists across view/project switches)
  const [exportJobs, setExportJobs] = useState<ExportJob[]>([]);
  const [selectedExportJobId, setSelectedExportJobId] = useState<string | null>(null);
  const exportAbortRefs = useRef<Map<string, AbortController>>(new Map());

  // Multi-clip timeline state (100% real ObjectURLs + IndexedDB blobs per clip)
  const [clipUrls, setClipUrls] = useState<Record<string, string>>({});
  const clipUrlsRef = useRef<Record<string, string>>({});
  const clipBlobsRef = useRef<Record<string, Blob>>({});
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const pendingClipSeekRef = useRef<{ clipId: string; localTime: number; shouldPlay: boolean } | null>(null);

  // Multi-photo batch queue for Enhance / Watermark Remover
  const [batchImages, setBatchImages] = useState<BatchImageItem[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const batchImagesRef = useRef<BatchImageItem[]>([]);
  useEffect(() => {
    batchImagesRef.current = batchImages;
  }, [batchImages]);

  useEffect(() => {
    clipUrlsRef.current = clipUrls;
  }, [clipUrls]);

  const clearAllClipUrls = useCallback(() => {
    Object.values(clipUrlsRef.current).forEach((u) => {
      if (u && u !== mediaUrl) URL.revokeObjectURL(u);
    });
    clipUrlsRef.current = {};
    clipBlobsRef.current = {};
    setClipUrls({});
    setActiveClipId(null);
    pendingClipSeekRef.current = null;
  }, [mediaUrl]);

  const hydrateProjectClips = useCallback(async (project: CaptionProject, fallbackBlob?: Blob | null) => {
    const nextUrls: Record<string, string> = {};
    const nextBlobs: Record<string, Blob> = {};
    const clips = Array.isArray(project.clips) ? project.clips : [];

    for (const clip of clips) {
      let blob: Blob | null = await loadClipBlob(project.id, clip.id);
      if (!blob && fallbackBlob && clip.id === project.id) blob = fallbackBlob;
      if (blob) {
        nextBlobs[clip.id] = blob;
        nextUrls[clip.id] = URL.createObjectURL(blob);
      }
    }

    if (clips.length > 0) {
      clipBlobsRef.current = nextBlobs;
      setClipUrls(nextUrls);
      setActiveClipId(clips[0].id);
    } else if (fallbackBlob) {
      setActiveClipId(project.id);
    }
  }, []);

  useEffect(() => {
    if (activeSheet !== 'enhance' && compareEnhance) {
      setCompareEnhance(false);
    }
    if (activeSheet !== 'watermark' && compareWatermark) {
      setCompareWatermark(false);
    }
  }, [activeSheet, compareEnhance, compareWatermark]);

  const currentEdit = useMemo(
    () => normalizeEditConfig(currentProject?.edit),
    [currentProject?.edit],
  );

  useEffect(() => {
    latestProjectRef.current = currentProject;
  }, [currentProject]);

  // Dark / Light mode exclusively controlled inside Settings
  useEffect(() => {
    const isDark = settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#0F1117' : '#F8F9FC');
    saveAppSettings(settings);
  }, [settings]);

  // Restore Creations vault & active session on boot
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [all, activeId] = await Promise.all([
        loadAllProjectsFromVault(),
        getActiveProjectId(),
      ]);
      if (cancelled) return;
      setSavedProjects(all);

      if (activeId) {
        const match = all.find((p) => p.id === activeId);
        if (match) {
          setCurrentProject({
            ...match,
            style: { ...DEFAULT_CAPTION_STYLE, ...match.style },
            edit: normalizeEditConfig(match.edit),
          });
          setDuration(match.durationSec || 0);
          const blob = await loadMediaBlob(match.id);
          if (!cancelled && blob) {
            setActiveMediaFile(blob);
            setMediaUrl(URL.createObjectURL(blob));
          }
          if (!cancelled) {
            await hydrateProjectClips(match, blob);
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Emergency auto-save on tab close/background
  useEffect(() => {
    const flushNow = () => {
      const cur = latestProjectRef.current;
      if (cur) {
        void saveProjectToVault(cur);
        void setActiveProjectId(cur.id);
      }
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    };
  }, [mediaUrl]);

  const handleUpdateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    setMode(next.defaultMode);
    setLanguageHint(next.defaultLanguage);
    setScriptMode(next.defaultScriptMode);
    setMaxWordsPerCue(next.defaultMaxWords);
    setIncludeSpeakers(next.defaultIncludeSpeakers);
    setSelectedPresetId(next.defaultPresetId);
  }, []);

  const flashAutoSaved = useCallback(() => {
    setJustAutoSaved(true);
    if (saveFlashTimerRef.current) window.clearTimeout(saveFlashTimerRef.current);
    saveFlashTimerRef.current = window.setTimeout(() => setJustAutoSaved(false), 1600);
  }, []);

  const persistProject = useCallback(
    (project: CaptionProject) => {
      const stamped: CaptionProject = { ...project, updatedAt: new Date().toISOString() };
      setCurrentProject(stamped);
      setSavedProjects((prev) => [stamped, ...prev.filter((p) => p.id !== stamped.id)]);
      void saveProjectToVault(stamped);
      void setActiveProjectId(stamped.id);
      flashAutoSaved();
    },
    [flashAutoSaved],
  );

  const handleToggleSaveProject = useCallback((id: string) => {
    setSavedProjects((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const updated = { ...p, isSaved: !p.isSaved, updatedAt: new Date().toISOString() };
        void saveProjectToVault(updated);
        if (latestProjectRef.current?.id === id) setCurrentProject(updated);
        return updated;
      }),
    );
  }, []);

  // Import media directly into the chosen tool (Enhancer, Captions, or Watermark Remover)
  const handleSelectMedia = useCallback(
    async (file: File, target: 'enhance' | 'captions' | 'watermark' = 'captions') => {
      setErrorMessage(null);
      setChunkBanner(null);
      setIsProcessing(false);
      if (mediaRef.current) mediaRef.current.pause();
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);

      const isImage =
        file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(file.name);
      const isAudio =
        !isImage &&
        (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(file.name));
      const mediaKind: CaptionProject['mediaKind'] = isImage ? 'image' : isAudio ? 'audio' : 'video';

      const nextUrl = URL.createObjectURL(file);
      const id = `proj-${Date.now()}`;
      const presetMatch = CAPTION_PRESETS.find((p) => p.id === selectedPresetId);
      const baseStyle: CaptionStyle = { ...(presetMatch?.style || DEFAULT_CAPTION_STYLE) };
      const now = new Date().toISOString();

      const startEdit = normalizeEditConfig(
        target === 'enhance'
          ? {
              enhancePreset: 'auto',
              enhanceStrength: 100,
              sharpness: 48,
              clarity: 32,
              denoise: 16,
              lowLightBoost: 22,
              vibrance: 24,
            }
          : target === 'watermark'
            ? {
                watermarkStrokes: [],
                watermarkRegions: [],
                watermarkBrushSize: 7,
              }
            : undefined,
      );

      const draftProject: CaptionProject = {
        id,
        title: file.name.replace(/\.[^.]+$/, ''),
        fileName: file.name,
        mediaKind,
        durationSec: 0,
        language: isImage
          ? target === 'watermark'
            ? 'Clean Photo'
            : 'Enhanced Photo'
          : languageHint === 'auto'
            ? 'Auto-detect'
            : languageHint,
        scriptMode,
        summary: '',
        mode,
        createdAt: now,
        updatedAt: now,
        isSaved: false,
        status: 'setup',
        segments: [],
        style: baseStyle,
        edit: startEdit,
      };

      clearAllClipUrls();
      setHistoryPast([]);
      setHistoryFuture([]);
      setActiveMediaFile(file);
      setMediaUrl(nextUrl);
      setCurrentTime(0);
      setDuration(0);
      setSourceVideoDims(null);
      setIsPlaying(false);
      setPreferredTool(target);
      setActiveSheet(target === 'watermark' && !isImage && !isAudio ? 'watermark' : null);
      setCaptionSheetTab('language');
      setShowTranscriptEditor(false);
      setCompareEnhance(false);
      setCompareWatermark(false);
      setActiveView('edits');
      const initialProject: CaptionProject =
        mediaKind === 'video'
          ? {
              ...draftProject,
              clips: [
                {
                  id,
                  fileName: file.name,
                  durationSec: 0,
                },
              ],
            }
          : draftProject;
      if (mediaKind === 'video') {
        clipBlobsRef.current = { [id]: file };
        setClipUrls({ [id]: nextUrl });
        setActiveClipId(id);
        void saveClipBlob(id, id, file, file.name);
      }
      persistProject(initialProject);
      void saveMediaBlob(id, file, file.name);

      // Capture real preview thumbnail asynchronously
      if (isImage) {
        void captureImageThumbnail(file).then((preview) => {
          if (preview.thumbnailDataUrl || preview.aspectRatio) {
            setCurrentProject((cur) => {
              if (!cur || cur.id !== id) return cur;
              const enriched = {
                ...cur,
                thumbnailDataUrl: preview.thumbnailDataUrl ?? cur.thumbnailDataUrl,
                aspectRatio: preview.aspectRatio ?? cur.aspectRatio,
              };
              setSavedProjects((prev) => [enriched, ...prev.filter((p) => p.id !== id)]);
              void saveProjectToVault(enriched);
              return enriched;
            });
          }
        });
      } else {
        // Pre-extract audio immediately in background for instant caption generation!
        if (file.size <= 160 * 1024 * 1024) {
          const preKey = `${id}::${mode}`;
          const prePromise = prepareChunkedMedia(file, undefined, mode);
          preextractedRef.current = { key: preKey, promise: prePromise };
          void prePromise
            .then((res) => {
              if (res.waveform.length > 0) {
                setCurrentProject((cur) => {
                  if (!cur || cur.id !== id) return cur;
                  const nextProj = {
                    ...cur,
                    waveform: res.waveform,
                    durationSec: cur.durationSec || res.durationSec || 0,
                  };
                  setSavedProjects((prev) => [nextProj, ...prev.filter((p) => p.id !== id)]);
                  void saveProjectToVault(nextProj);
                  return nextProj;
                });
              }
            })
            .catch(() => {
              if (preextractedRef.current?.key === preKey) preextractedRef.current = null;
            });
        }

        if (!isAudio) {
          void captureVideoPreview(file).then((preview) => {
            if (preview.thumbnailDataUrl || preview.aspectRatio || preview.durationSec) {
              setCurrentProject((cur) => {
                if (!cur || cur.id !== id) return cur;
                const nextClips =
                  Array.isArray(cur.clips) && cur.clips.length > 0
                    ? cur.clips.map((c) =>
                        c.id === id
                          ? {
                              ...c,
                              thumbnailDataUrl: preview.thumbnailDataUrl ?? c.thumbnailDataUrl,
                              aspectRatio: preview.aspectRatio ?? c.aspectRatio,
                              durationSec: c.durationSec || preview.durationSec || 0,
                            }
                          : c,
                      )
                    : cur.clips;
                const enriched = {
                  ...cur,
                  thumbnailDataUrl: preview.thumbnailDataUrl ?? cur.thumbnailDataUrl,
                  aspectRatio: preview.aspectRatio ?? cur.aspectRatio,
                  durationSec: cur.durationSec || preview.durationSec || 0,
                  clips: nextClips,
                };
                setSavedProjects((prev) => [enriched, ...prev.filter((p) => p.id !== id)]);
                void saveProjectToVault(enriched);
                return enriched;
              });
            }
          });
        }
      }
    },
    [mediaUrl, selectedPresetId, languageHint, scriptMode, mode, persistProject, clearAllClipUrls],
  );

  // Ultra-fast parallel caption generation (supports single-clip and multi-clip timelines!)
  const handleStartCaptioning = useCallback(async () => {
    if (!currentProject || currentProject.mediaKind === 'image') return;
    const projectId = currentProject.id;
    const clipList = getEffectiveClips(currentProject, duration);
    const isMulti = currentProject.mediaKind === 'video' && clipList.length > 1;

    if (isMulti) {
      setErrorMessage(null);
      setStatusMessage(null);
      setChunkBanner(null);
      setIsProcessing(true);
      setProcessingLabel(`Preparing ${clipList.length} clips`);
      setProcessingDetail(undefined);
      setProcessingPct(8);
      const totalStartedAt = Date.now();

      try {
        const offsets = buildClipTimelineOffsets(clipList).offsets;
        let detectedLanguage = languageHint === 'auto' ? 'English' : languageHint;
        let summary = '';
        let mergedAll: CaptionSegment[] = [];

        const clipSegmentsMap = new Map<number, CaptionSegment[]>();
        let doneClips = 0;

        // Process up to 3 clips concurrently, and all chunks within a clip concurrently (max 3)
        const CLIP_CONCURRENCY = 3;
        for (let ci = 0; ci < offsets.length; ci += CLIP_CONCURRENCY) {
          const batchEntries = offsets.slice(ci, ci + CLIP_CONCURRENCY).map((entry, localIdx) => ({
            entry,
            idx: ci + localIdx,
          }));
          setProcessingLabel(
            batchEntries.length > 1
              ? `Syncing clips ${ci + 1}–${Math.min(offsets.length, ci + batchEntries.length)} of ${offsets.length}`
              : `Syncing clip ${ci + 1} of ${offsets.length}`,
          );
          setProcessingDetail(batchEntries.map((b) => b.entry.clip.fileName).join(' · '));

          await Promise.all(
            batchEntries.map(async ({ entry, idx }) => {
              let blob: Blob | null = clipBlobsRef.current[entry.clip.id] || null;
              if (!blob) blob = await loadClipBlob(projectId, entry.clip.id);
              if (!blob) {
                doneClips++;
                return;
              }
              const clipFile =
                blob instanceof File
                  ? blob
                  : new File([blob], entry.clip.fileName, { type: blob.type || 'video/mp4' });
              const prepared = await prepareChunkedMedia(clipFile, undefined, mode);

              const chunkSegs: Array<CaptionSegment[]> = [];
              for (let k = 0; k < prepared.chunks.length; k += 3) {
                const cSlice = prepared.chunks.slice(k, k + 3);
                const cRes = await Promise.all(
                  cSlice.map(async (chunk, relIdx) => {
                    const chunkIdx = k + relIdx;
                    const response = await fetch('/api/transcribe', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        mediaBase64: chunk.mediaBase64,
                        mimeType: chunk.mimeType,
                        durationSec: chunk.durationSec,
                        chunkOffsetSec: entry.globalStart + chunk.offsetSec,
                        chunkIndex: chunkIdx,
                        chunkCount: prepared.chunks.length,
                        mode,
                        languageHint,
                        scriptMode,
                        maxWordsPerCue,
                        includeSpeakers,
                        allowSilentChunk: true,
                      }),
                    });
                    const rawText = await response.text();
                    let payload: {
                      error?: string;
                      language?: string;
                      summary?: string;
                      segments?: CaptionSegment[];
                    } = {};
                    try {
                      payload = rawText ? (JSON.parse(rawText) as typeof payload) : {};
                    } catch {
                      payload = {};
                    }
                    if (!response.ok) {
                      throw new Error(payload?.error || `Transcription failed on clip ${idx + 1}.`);
                    }
                    if (idx === 0 && chunkIdx === 0) {
                      if (payload.language) detectedLanguage = payload.language;
                      if (payload.summary) summary = payload.summary;
                    }
                    return { chunkIdx, segments: Array.isArray(payload.segments) ? payload.segments : [] };
                  }),
                );
                for (const r of cRes) chunkSegs[r.chunkIdx] = r.segments;
              }

              let clipMerged: CaptionSegment[] = [];
              for (const segs of chunkSegs) {
                if (segs && segs.length > 0) clipMerged = mergeChunkSegments(clipMerged, segs);
              }
              clipSegmentsMap.set(idx, clipMerged);
              doneClips++;
              setProcessingPct(Math.min(94, Math.round(10 + (doneClips / offsets.length) * 84)));
            }),
          );
        }

        for (let idx = 0; idx < offsets.length; idx++) {
          const segs = clipSegmentsMap.get(idx);
          if (segs && segs.length > 0) mergedAll = mergeChunkSegments(mergedAll, segs);
        }

        if (mergedAll.length === 0) throw new Error('No clear speech was detected in these clips.');
        const latest = latestProjectRef.current;
        if (latest && latest.id === projectId) {
          persistProject({
            ...latest,
            language: detectedLanguage,
            summary,
            mode,
            scriptMode,
            processingMs: Date.now() - totalStartedAt,
            status: 'ready',
            segments: mergedAll,
          });
        }
        setProcessingPct(100);
        setStatusMessage(`Generated ${mergedAll.length} caption lines across ${clipList.length} clips!`);
        window.setTimeout(() => setStatusMessage(null), 2800);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to generate captions for these clips.');
      } finally {
        setIsProcessing(false);
        setChunkBanner(null);
        setProcessingDetail(undefined);
      }
      return;
    }

    let sourceBlob: Blob | null = activeMediaFile;
    if (!sourceBlob) sourceBlob = await loadMediaBlob(currentProject.id);
    if (!sourceBlob) {
      setErrorMessage('Please attach the video or audio file first.');
      return;
    }

    const file =
      sourceBlob instanceof File
        ? sourceBlob
        : new File([sourceBlob], currentProject.fileName, { type: sourceBlob.type || 'video/mp4' });

    setErrorMessage(null);
    setStatusMessage(null);
    setChunkBanner(null);
    setIsProcessing(true);
    setProcessingLabel('Preparing fast audio sync');
    setProcessingDetail(`${file.name} · ${formatBytes(file.size)}`);
    setProcessingPct(15);

    const totalStartedAt = Date.now();

    try {
      const preKey = `${projectId}::${mode}`;
      let prepared: ChunkedMediaResult;
      if (preextractedRef.current && preextractedRef.current.key === preKey) {
        setProcessingLabel('Audio ready — syncing fast');
        setProcessingPct(42);
        try {
          prepared = await preextractedRef.current.promise;
        } catch {
          preextractedRef.current = null;
          prepared = await prepareChunkedMedia(
            file,
            (label, pct) => {
              setProcessingLabel(label);
              setProcessingPct(pct);
            },
            mode,
          );
        }
      } else {
        prepared = await prepareChunkedMedia(
          file,
          (label, pct) => {
            setProcessingLabel(label);
            setProcessingPct(pct);
          },
          mode,
        );
      }

      const totalChunks = prepared.chunks.length;
      let detectedLanguage = languageHint === 'auto' ? 'English' : languageHint;
      let summary = '';

      const transcribeOneChunk = async (chunkIndex: number) => {
        const chunk = prepared.chunks[chunkIndex];
        const response = await fetch('/api/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mediaBase64: chunk.mediaBase64,
            mimeType: chunk.mimeType,
            durationSec: chunk.durationSec,
            chunkOffsetSec: chunk.offsetSec,
            chunkIndex,
            chunkCount: totalChunks,
            mode,
            languageHint,
            scriptMode,
            maxWordsPerCue,
            includeSpeakers,
            allowSilentChunk: totalChunks > 1,
          }),
        });
        const rawText = await response.text();
        let payload: { error?: string; language?: string; summary?: string; segments?: CaptionSegment[] } = {};
        try {
          payload = rawText ? (JSON.parse(rawText) as typeof payload) : {};
        } catch {
          payload = {};
        }
        if (!response.ok) {
          throw new Error(
            payload?.error ||
              (response.status === 413
                ? 'Audio clip is too large. Try a shorter clip.'
                : `Transcription failed (HTTP ${response.status}). Please try again.`),
          );
        }
        return { chunkIndex, payload };
      };

      setProcessingLabel(
        totalChunks > 1 ? `Syncing ${totalChunks} parts fast` : mode === 'precision' ? 'Accurate sync' : 'Syncing captions',
      );
      setProcessingDetail(`${formatBytes(file.size)} · ${formatShortTime(prepared.durationSec)}`);
      setProcessingPct(52);

      const chunkResults: Map<number, CaptionSegment[]> = new Map();
      const rebuildMerged = () => {
        let merged: CaptionSegment[] = [];
        for (let idx = 0; idx < totalChunks; idx++) {
          const list = chunkResults.get(idx);
          if (list && list.length > 0) merged = mergeChunkSegments(merged, list);
        }
        return merged;
      };

      const saveProgress = (segs: CaptionSegment[], status: 'processing' | 'ready') => {
        const latest = latestProjectRef.current;
        if (!latest || latest.id !== projectId) return;
        persistProject({
          ...latest,
          durationSec: prepared.durationSec || latest.durationSec || (segs.at(-1)?.end ?? 0),
          language: detectedLanguage,
          summary,
          mode,
          scriptMode,
          processingMs: Date.now() - totalStartedAt,
          status,
          segments: segs,
          waveform: prepared.waveform,
        });
      };

      // 1–3 chunks fire ALL in parallel simultaneously!
      if (totalChunks <= 3) {
        const results = await Promise.all(
          Array.from({ length: totalChunks }, (_, idx) => transcribeOneChunk(idx)),
        );
        for (const r of results) {
          if (r.chunkIndex === 0) {
            if (r.payload.language) detectedLanguage = r.payload.language;
            if (r.payload.summary) summary = r.payload.summary;
          }
          chunkResults.set(r.chunkIndex, Array.isArray(r.payload.segments) ? r.payload.segments : []);
        }
        const mergedAll = rebuildMerged();
        if (mergedAll.length === 0) throw new Error('No clear speech was detected in this file.');
        if (prepared.durationSec > 0) setDuration(prepared.durationSec);
        setProcessingPct(100);
        saveProgress(mergedAll, 'ready');
        setIsProcessing(false);
        setStatusMessage(`Generated ${mergedAll.length} caption lines!`);
        window.setTimeout(() => setStatusMessage(null), 2800);
        return;
      }

      // Long videos: chunk 0 unlocks preview immediately, rest run 3x parallel
      const first = await transcribeOneChunk(0);
      if (first.payload.language) detectedLanguage = first.payload.language;
      if (first.payload.summary) summary = first.payload.summary;
      chunkResults.set(0, Array.isArray(first.payload.segments) ? first.payload.segments : []);
      if (prepared.durationSec > 0) setDuration(prepared.durationSec);
      saveProgress(rebuildMerged(), 'processing');
      setIsProcessing(false);

      let completed = 1;
      for (let i = 1; i < totalChunks; i += 3) {
        const batchIndices = [i];
        if (i + 1 < totalChunks) batchIndices.push(i + 1);
        if (i + 2 < totalChunks) batchIndices.push(i + 2);
        setChunkBanner(
          `Syncing parts ${completed + 1}–${Math.min(totalChunks, completed + batchIndices.length)} of ${totalChunks}…`,
        );
        const results = await Promise.all(batchIndices.map((idx) => transcribeOneChunk(idx)));
        for (const r of results) {
          chunkResults.set(r.chunkIndex, Array.isArray(r.payload.segments) ? r.payload.segments : []);
          completed++;
        }
        saveProgress(rebuildMerged(), completed === totalChunks ? 'ready' : 'processing');
      }
      if (rebuildMerged().length === 0) throw new Error('No clear speech was detected in this file.');
      setChunkBanner(null);
      setStatusMessage(`Generated ${rebuildMerged().length} caption lines!`);
      window.setTimeout(() => setStatusMessage(null), 2800);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to generate captions for this file.');
    } finally {
      setIsProcessing(false);
      setChunkBanner(null);
      setProcessingDetail(undefined);
    }
  }, [
    currentProject,
    activeMediaFile,
    duration,
    languageHint,
    scriptMode,
    mode,
    maxWordsPerCue,
    includeSpeakers,
    persistProject,
  ]);

  const handleAttachMedia = useCallback(
    async (file: File) => {
      if (!currentProject) return;
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
      const nextUrl = URL.createObjectURL(file);
      const isImage = file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(file.name);
      const isAudio = !isImage && (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(file.name));
      setActiveMediaFile(file);
      setMediaUrl(nextUrl);
      setCurrentTime(0);
      setSourceVideoDims(null);
      setIsPlaying(false);
      void saveMediaBlob(currentProject.id, file, file.name);
      const preview = isImage
        ? await captureImageThumbnail(file)
        : !isAudio
          ? await captureVideoPreview(file)
          : {};
      persistProject({
        ...currentProject,
        fileName: file.name,
        mediaKind: isImage ? 'image' : isAudio ? 'audio' : 'video',
        thumbnailDataUrl: preview.thumbnailDataUrl ?? currentProject.thumbnailDataUrl,
        aspectRatio: preview.aspectRatio ?? currentProject.aspectRatio,
      });
    },
    [currentProject, mediaUrl, persistProject],
  );

  const effectiveClips = useMemo(
    () => getEffectiveClips(currentProject, duration),
    [currentProject, duration],
  );

  const timelineInfo = useMemo(
    () => buildClipTimelineOffsets(effectiveClips),
    [effectiveClips],
  );
  const timelineOffsets = timelineInfo.offsets;
  const totalTimelineDuration =
    timelineInfo.totalDuration || duration || currentProject?.durationSec || 0;

  const activeClipEntry = useMemo(() => {
    if (timelineOffsets.length === 0) return null;
    if (activeClipId) {
      const found = timelineOffsets.find((o) => o.clip.id === activeClipId);
      if (found) return found;
    }
    return timelineOffsets[0];
  }, [timelineOffsets, activeClipId]);

  const activeClipUrl = useMemo(() => {
    if (!currentProject) return mediaUrl;
    if (activeClipEntry) {
      const direct = clipUrls[activeClipEntry.clip.id];
      if (direct) return direct;
      if (activeClipEntry.clip.id === currentProject.id) return mediaUrl;
    }
    return mediaUrl;
  }, [currentProject, activeClipEntry, clipUrls, mediaUrl]);

  const exportClips = useMemo(() => {
    if (!currentProject || currentProject.mediaKind !== 'video') return [];
    return timelineOffsets
      .map((entry) => {
        const url =
          clipUrls[entry.clip.id] || (entry.clip.id === currentProject.id ? mediaUrl || '' : '');
        return {
          url,
          trimStartSec: entry.clip.trimStartSec,
          trimEndSec: entry.clip.trimEndSec,
          durationSec: entry.clip.durationSec,
        };
      })
      .filter((c) => Boolean(c.url));
  }, [currentProject, timelineOffsets, clipUrls, mediaUrl]);

  const activeSegment = useMemo(() => {
    if (!currentProject) return null;
    return (
      currentProject.segments.find(
        (s) => currentTime >= s.start - 0.05 && currentTime <= s.end + 0.05,
      ) || null
    );
  }, [currentProject, currentTime]);

  const handleSeek = useCallback(
    (time: number) => {
      const safe = Math.max(0, time);
      if (timelineOffsets.length > 1) {
        const hit = findClipAtGlobalTime(timelineOffsets, safe);
        if (hit) {
          setCurrentTime(safe);
          if (hit.entry.clip.id !== activeClipEntry?.clip.id) {
            const wasPlaying = Boolean(mediaRef.current && !mediaRef.current.paused);
            pendingClipSeekRef.current = {
              clipId: hit.entry.clip.id,
              localTime: hit.localTime,
              shouldPlay: wasPlaying,
            };
            setActiveClipId(hit.entry.clip.id);
          } else if (mediaRef.current) {
            mediaRef.current.currentTime = hit.localTime;
          }
          return;
        }
      }
      setCurrentTime(safe);
      if (mediaRef.current) mediaRef.current.currentTime = safe;
    },
    [timelineOffsets, activeClipEntry],
  );

  const handleClipEnded = useCallback(() => {
    if (!activeClipEntry || timelineOffsets.length <= 1) {
      setIsPlaying(false);
      return;
    }
    const nextIdx = activeClipEntry.index + 1;
    if (nextIdx < timelineOffsets.length) {
      const next = timelineOffsets[nextIdx];
      pendingClipSeekRef.current = {
        clipId: next.clip.id,
        localTime: next.localStart,
        shouldPlay: true,
      };
      setActiveClipId(next.clip.id);
      setCurrentTime(next.globalStart);
    } else {
      setIsPlaying(false);
    }
  }, [activeClipEntry, timelineOffsets]);

  const handleMediaLoaded = useCallback(
    (videoEl: HTMLVideoElement) => {
      const pending = pendingClipSeekRef.current;
      if (pending && pending.clipId === activeClipEntry?.clip.id) {
        pendingClipSeekRef.current = null;
        try {
          videoEl.currentTime = Math.max(0, Math.min(videoEl.duration || pending.localTime, pending.localTime));
        } catch {
          // ignore
        }
        if (pending.shouldPlay) {
          videoEl.play().catch(() => {});
        }
      }
    },
    [activeClipEntry],
  );

  const handleAddClips = useCallback(
    async (files: File[]) => {
      if (!currentProject || currentProject.mediaKind !== 'video' || files.length === 0) return;
      const valid = files.filter(
        (f) => f.type.startsWith('video/') || /\.(mp4|mov|webm|mkv)$/i.test(f.name),
      );
      if (valid.length === 0) {
        setErrorMessage('Please choose video files to add.');
        return;
      }

      setErrorMessage(null);
      const baseClips: TimelineClip[] = getEffectiveClips(currentProject, duration);
      const added: TimelineClip[] = [];
      const newUrlMap: Record<string, string> = {};

      for (const file of valid) {
        const clipId = `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const url = URL.createObjectURL(file);
        newUrlMap[clipId] = url;
        clipBlobsRef.current[clipId] = file;
        void saveClipBlob(currentProject.id, clipId, file, file.name);
        const preview = await captureVideoPreview(file);
        added.push({
          id: clipId,
          fileName: file.name,
          durationSec: preview.durationSec || 0,
          thumbnailDataUrl: preview.thumbnailDataUrl,
          aspectRatio: preview.aspectRatio,
        });
      }

      // Ensure original first clip blob is also cached under its clip id
      if (baseClips.length === 1 && baseClips[0].id === currentProject.id && activeMediaFile) {
        clipBlobsRef.current[currentProject.id] = activeMediaFile;
        if (mediaUrl) newUrlMap[currentProject.id] = clipUrlsRef.current[currentProject.id] || mediaUrl;
      }

      const nextClips = [...baseClips, ...added];
      const nextTotal = buildClipTimelineOffsets(nextClips).totalDuration;
      setClipUrls((prev) => ({ ...prev, ...newUrlMap }));
      pushHistory(currentProject);
      persistProject({
        ...currentProject,
        clips: nextClips,
        durationSec: nextTotal || currentProject.durationSec,
      });
      setStatusMessage(added.length === 1 ? 'Added 1 clip to timeline!' : `Added ${added.length} clips to timeline!`);
      window.setTimeout(() => setStatusMessage(null), 2400);
    },
    [currentProject, duration, activeMediaFile, mediaUrl, persistProject],
  );

  const handleSelectClip = useCallback(
    (clipId: string) => {
      const target = timelineOffsets.find((o) => o.clip.id === clipId);
      if (!target) return;
      const wasPlaying = Boolean(mediaRef.current && !mediaRef.current.paused);
      pendingClipSeekRef.current = {
        clipId: target.clip.id,
        localTime: target.localStart,
        shouldPlay: wasPlaying,
      };
      setActiveClipId(target.clip.id);
      setCurrentTime(target.globalStart);
      if (target.clip.id === activeClipEntry?.clip.id && mediaRef.current) {
        mediaRef.current.currentTime = target.localStart;
        pendingClipSeekRef.current = null;
      }
    },
    [timelineOffsets, activeClipEntry],
  );

  const handleMoveClip = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (!currentProject) return;
      const base = getEffectiveClips(currentProject, duration);
      const nextClips = moveClipInList(base, fromIndex, toIndex);
      if (nextClips === base) return;
      pushHistory(currentProject);
      persistProject({
        ...currentProject,
        clips: nextClips,
        durationSec: buildClipTimelineOffsets(nextClips).totalDuration || currentProject.durationSec,
      });
    },
    [currentProject, duration, persistProject],
  );

  const handleReplaceClip = useCallback(
    async (clipId: string, file: File) => {
      if (!currentProject) return;
      const base = getEffectiveClips(currentProject, duration);
      const idx = base.findIndex((c) => c.id === clipId);
      if (idx === -1) return;

      const oldUrl = clipUrlsRef.current[clipId];
      const nextUrl = URL.createObjectURL(file);
      const preview = await captureVideoPreview(file);
      const nextClip: TimelineClip = {
        id: clipId,
        fileName: file.name,
        durationSec: preview.durationSec || 0,
        thumbnailDataUrl: preview.thumbnailDataUrl,
        aspectRatio: preview.aspectRatio,
      };
      clipBlobsRef.current[clipId] = file;
      setClipUrls((prev) => ({ ...prev, [clipId]: nextUrl }));
      void saveClipBlob(currentProject.id, clipId, file, file.name);
      if (idx === 0) {
        setActiveMediaFile(file);
        setMediaUrl(nextUrl);
        void saveMediaBlob(currentProject.id, file, file.name);
      }
      if (oldUrl && oldUrl !== nextUrl && oldUrl !== mediaUrl) {
        setTimeout(() => URL.revokeObjectURL(oldUrl), 800);
      }

      const nextClips = base.slice();
      nextClips[idx] = nextClip;
      pushHistory(currentProject);
      persistProject({
        ...currentProject,
        fileName: idx === 0 ? file.name : currentProject.fileName,
        thumbnailDataUrl: idx === 0 ? preview.thumbnailDataUrl ?? currentProject.thumbnailDataUrl : currentProject.thumbnailDataUrl,
        aspectRatio: idx === 0 ? preview.aspectRatio ?? currentProject.aspectRatio : currentProject.aspectRatio,
        clips: nextClips,
        durationSec: buildClipTimelineOffsets(nextClips).totalDuration || currentProject.durationSec,
      });
      setStatusMessage('Clip replaced!');
      window.setTimeout(() => setStatusMessage(null), 2000);
    },
    [currentProject, duration, mediaUrl, persistProject],
  );

  const handleDeleteClip = useCallback(
    (clipId: string) => {
      if (!currentProject) return;
      const base = getEffectiveClips(currentProject, duration);
      if (base.length <= 1) return;
      const idx = base.findIndex((c) => c.id === clipId);
      if (idx === -1) return;

      const nextClips = base.filter((c) => c.id !== clipId);
      const nextActive = nextClips[Math.min(idx, nextClips.length - 1)];
      const oldUrl = clipUrlsRef.current[clipId];
      if (oldUrl && oldUrl !== mediaUrl) {
        URL.revokeObjectURL(oldUrl);
      }
      delete clipBlobsRef.current[clipId];
      setClipUrls((prev) => {
        const copy = { ...prev };
        delete copy[clipId];
        return copy;
      });
      void deleteClipBlob(currentProject.id, clipId);

      pushHistory(currentProject);
      const nextTotal = buildClipTimelineOffsets(nextClips).totalDuration;
      persistProject({
        ...currentProject,
        clips: nextClips,
        durationSec: nextTotal || currentProject.durationSec,
      });
      if (activeClipId === clipId && nextActive) {
        setActiveClipId(nextActive.id);
        setCurrentTime(0);
      }
      setStatusMessage('Clip removed');
      window.setTimeout(() => setStatusMessage(null), 1800);
    },
    [currentProject, duration, activeClipId, mediaUrl, persistProject],
  );

  const handleTogglePlay = useCallback(() => {
    const el = mediaRef.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  }, []);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (mediaRef.current) mediaRef.current.muted = next;
      return next;
    });
  }, []);

  const pushHistory = useCallback((snapshot: CaptionProject) => {
    setHistoryPast((prev) => [...prev.slice(-29), snapshot]);
    setHistoryFuture([]);
  }, []);

  const handleUndo = useCallback(() => {
    if (!currentProject || historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((prev) => prev.slice(0, -1));
    setHistoryFuture((prev) => [currentProject, ...prev.slice(0, 29)]);
    persistProject(previous);
  }, [currentProject, historyPast, persistProject]);

  const handleRedo = useCallback(() => {
    if (!currentProject || historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryFuture((prev) => prev.slice(1));
    setHistoryPast((prev) => [...prev.slice(-29), currentProject]);
    persistProject(next);
  }, [currentProject, historyFuture, persistProject]);

  const handleUpdateEdit = useCallback(
    (edit: VideoEditConfig) => {
      if (!currentProject) return;
      pushHistory(currentProject);
      persistProject({ ...currentProject, edit });
    },
    [currentProject, pushHistory, persistProject],
  );

  const handleChangeSpeed = useCallback(
    (rate: number) => {
      setPlaybackRate(rate);
      if (mediaRef.current) mediaRef.current.playbackRate = rate;
      if (currentProject) {
        persistProject({ ...currentProject, edit: { ...currentEdit, speed: rate } });
      }
    },
    [currentProject, currentEdit, persistProject],
  );

  const handleCaptureCover = useCallback(() => {
    const el = mediaRef.current;
    if (!currentProject || !el || !(el instanceof HTMLVideoElement) || el.videoWidth === 0) return;
    try {
      const targetW = 480;
      const ratio = el.videoHeight / el.videoWidth;
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = Math.max(240, Math.round(targetW * ratio));
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.filter = buildFilterCss(currentEdit, { skipSharpenUrl: true });
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      persistProject({ ...currentProject, thumbnailDataUrl: canvas.toDataURL('image/jpeg', 0.82) });
    } catch {
      // ignore
    }
  }, [currentProject, currentEdit, persistProject]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape' && isEditable) {
        target.blur();
        return;
      }
      if (isEditable || activeView !== 'edits' || !currentProject) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (!mediaUrl || currentProject.mediaKind === 'image') return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key.toLowerCase() === 'j') {
        handleSeek(Math.max(0, currentTime - 3));
      } else if (e.key.toLowerCase() === 'l') {
        handleSeek(Math.min(duration || 0, currentTime + 3));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, currentProject, mediaUrl, handleTogglePlay, handleSeek, handleUndo, handleRedo, currentTime, duration]);

  const handleUpdateSegments = (segments: CaptionSegment[]) => {
    if (!currentProject) return;
    pushHistory(currentProject);
    persistProject({ ...currentProject, segments });
  };

  const handleUpdateStyle = (style: CaptionStyle) => {
    if (!currentProject) return;
    pushHistory(currentProject);
    persistProject({ ...currentProject, style });
  };

  const handleTranslate = async (targetLanguage: string) => {
    if (!currentProject) return;
    setErrorMessage(null);
    setIsAiBusy(true);
    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ segments: currentProject.segments, targetLanguage }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Translation failed.');
      persistProject({
        ...currentProject,
        language: data.language || targetLanguage,
        segments: data.segments,
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setIsAiBusy(false);
    }
  };

  const handleReformat = async (preset: 'reels' | 'single' | 'balanced' | 'subtitle' | 'clean') => {
    if (!currentProject) return;
    setErrorMessage(null);
    setIsAiBusy(true);
    try {
      const res = await fetch('/api/reformat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          segments: currentProject.segments,
          preset,
          durationSec: currentProject.durationSec,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not reformat captions.');
      persistProject({ ...currentProject, segments: data.segments });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not reformat captions.');
    } finally {
      setIsAiBusy(false);
    }
  };

  const handleOpenCreation = useCallback(
    async (project: CaptionProject) => {
      clearAllClipUrls();
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
      setMediaUrl(null);
      setActiveMediaFile(null);
      setHistoryPast([]);
      setHistoryFuture([]);
      const normalized = {
        ...project,
        style: { ...DEFAULT_CAPTION_STYLE, ...project.style },
        edit: normalizeEditConfig(project.edit),
      };
      setCurrentProject(normalized);
      void setActiveProjectId(project.id);
      setCurrentTime(0);
      setDuration(project.durationSec);
      setSourceVideoDims(null);
      setIsPlaying(false);
      setErrorMessage(null);
      setActiveSheet(null);
      setCaptionSheetTab('language');
      setShowTranscriptEditor(false);
      setActiveView('edits');

      const blob = await loadMediaBlob(project.id);
      if (blob) {
        setActiveMediaFile(blob);
        setMediaUrl(URL.createObjectURL(blob));
      }
      await hydrateProjectClips(normalized, blob);
    },
    [mediaUrl, clearAllClipUrls, hydrateProjectClips],
  );

  const handleDeleteCreation = useCallback(
    (id: string) => {
      const target = savedProjects.find((p) => p.id === id);
      void deleteProjectFromVault(
        id,
        target?.clips?.map((c) => c.id),
      );
      setSavedProjects((prev) => prev.filter((p) => p.id !== id));
      if (currentProject?.id === id) {
        clearAllClipUrls();
        if (mediaUrl) URL.revokeObjectURL(mediaUrl);
        setMediaUrl(null);
        setActiveMediaFile(null);
        setCurrentProject(null);
        setSourceVideoDims(null);
        setHistoryPast([]);
        setHistoryFuture([]);
        void setActiveProjectId(null);
      }
    },
    [savedProjects, currentProject, mediaUrl, clearAllClipUrls],
  );

  const handleDeleteManyCreations = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      ids.forEach((id) => {
        const target = savedProjects.find((p) => p.id === id);
        void deleteProjectFromVault(
          id,
          target?.clips?.map((c) => c.id),
        );
      });
      setSavedProjects((prev) => prev.filter((p) => !idSet.has(p.id)));
      if (currentProject && idSet.has(currentProject.id)) {
        clearAllClipUrls();
        if (mediaUrl) URL.revokeObjectURL(mediaUrl);
        setMediaUrl(null);
        setActiveMediaFile(null);
        setCurrentProject(null);
        setSourceVideoDims(null);
        setHistoryPast([]);
        setHistoryFuture([]);
        void setActiveProjectId(null);
      }
    },
    [savedProjects, currentProject, mediaUrl, clearAllClipUrls],
  );

  const handleClearAll = useCallback(() => {
    void clearVault();
    setSavedProjects([]);
    clearAllClipUrls();
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    setMediaUrl(null);
    setActiveMediaFile(null);
    setCurrentProject(null);
    setSourceVideoDims(null);
    setHistoryPast([]);
    setHistoryFuture([]);
  }, [mediaUrl, clearAllClipUrls]);

  const pinnedCount = useMemo(() => savedProjects.filter((p) => p.isSaved).length, [savedProjects]);

  const showEditor = activeView === 'edits' && Boolean(currentProject);
  const isImageEditor = showEditor && currentProject?.mediaKind === 'image';
  const isVideoOrAudioEditor = showEditor && currentProject?.mediaKind !== 'image';

  // Live preview cue when browsing caption styles before captions exist
  const displaySegment = useMemo(() => {
    if (activeSegment) return activeSegment;
    if (!currentProject || currentProject.segments.length > 0) return null;
    if (activeSheet === 'captions' && captionSheetTab === 'style') {
      const t0 = Math.floor(currentTime / 2) * 2;
      return {
        id: 'preview-cue',
        start: t0,
        end: t0 + 2,
        text: 'Preview caption style',
        words: [
          { word: 'Preview', start: t0, end: t0 + 0.65 },
          { word: 'caption', start: t0 + 0.65, end: t0 + 1.3 },
          { word: 'style', start: t0 + 1.3, end: t0 + 2 },
        ],
      };
    }
    return null;
  }, [activeSegment, currentProject, activeSheet, captionSheetTab, currentTime]);

  const previewStyle = useMemo(() => {
    if (!currentProject) return DEFAULT_CAPTION_STYLE;
    if (
      activeSheet === 'captions' &&
      captionSheetTab === 'style' &&
      displaySegment?.id === 'preview-cue' &&
      currentProject.style.positionY > 46
    ) {
      return { ...currentProject.style, positionY: 34 };
    }
    return currentProject.style;
  }, [currentProject, activeSheet, captionSheetTab, displaySegment]);

  const handleToggleSheet = useCallback((tool: StudioInspectorTab) => {
    setActiveSheet((prev) => (prev === tool ? null : tool));
  }, []);

  const updateExportJob = useCallback((id: string, patch: Partial<ExportJob>) => {
    setExportJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...patch } : j)));
  }, []);

  const handleCancelExportJob = useCallback((id: string) => {
    const controller = exportAbortRefs.current.get(id);
    if (controller) {
      controller.abort();
      exportAbortRefs.current.delete(id);
    }
    setExportJobs((prev) =>
      prev.map((j) =>
        j.id === id && j.status === 'processing'
          ? { ...j, status: 'cancelled', statusLabel: 'Cancelled' }
          : j,
      ),
    );
  }, []);

  const handleDeleteExportJob = useCallback((id: string) => {
    const controller = exportAbortRefs.current.get(id);
    if (controller) {
      controller.abort();
      exportAbortRefs.current.delete(id);
    }
    setExportJobs((prev) => {
      const target = prev.find((j) => j.id === id);
      if (target?.blobUrl) URL.revokeObjectURL(target.blobUrl);
      const next = prev.filter((j) => j.id !== id);
      setSelectedExportJobId((sel) => (sel === id ? (next[0]?.id ?? null) : sel));
      return next;
    });
  }, []);

  const handleDeleteExportJobs = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    ids.forEach((id) => {
      const controller = exportAbortRefs.current.get(id);
      if (controller) {
        controller.abort();
        exportAbortRefs.current.delete(id);
      }
    });
    setExportJobs((prev) => {
      const next: ExportJob[] = [];
      for (const j of prev) {
        if (idSet.has(j.id)) {
          if (j.blobUrl) URL.revokeObjectURL(j.blobUrl);
        } else {
          next.push(j);
        }
      }
      setSelectedExportJobId((sel) =>
        sel && next.some((k) => k.id === sel) ? sel : (next[0]?.id ?? null),
      );
      return next;
    });
  }, []);

  const handleClearFinishedExports = useCallback(() => {
    setExportJobs((prev) => {
      const kept: ExportJob[] = [];
      for (const j of prev) {
        if (j.status === 'processing') {
          kept.push(j);
        } else if (j.blobUrl) {
          URL.revokeObjectURL(j.blobUrl);
        }
      }
      setSelectedExportJobId((sel) =>
        sel && kept.some((k) => k.id === sel) ? sel : (kept[0]?.id ?? null),
      );
      return kept;
    });
  }, []);

  const handleImageExported = useCallback(
    (payload: ExportedImagePayload) => {
      const id = `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const blobUrl = URL.createObjectURL(payload.blob);
      const job: ExportJob = {
        id,
        projectId: currentProject?.id || 'image',
        title: payload.title,
        fileName: payload.fileName,
        mediaKind: 'image',
        mimeType: payload.mimeType,
        ext: payload.ext,
        status: 'ready',
        progress: 100,
        statusLabel: 'Ready',
        width: payload.width,
        height: payload.height,
        qualityLabel: payload.qualityLabel,
        sizeBytes: payload.blob.size,
        blobUrl,
        blob: payload.blob,
        thumbnailDataUrl: currentProject?.thumbnailDataUrl,
        createdAt: new Date().toISOString(),
      };
      setExportJobs((prev) => [job, ...prev]);
      setSelectedExportJobId(id);
      if (payload.openPage !== false) {
        setActiveView('exports');
      }
    },
    [currentProject],
  );

  const startBackgroundVideoExport = useCallback(() => {
    if (!currentProject || !mediaUrl || currentProject.mediaKind !== 'video') {
      setErrorMessage('Please attach a video file first to export.');
      return;
    }
    if (mediaRef.current) mediaRef.current.pause();
    setErrorMessage(null);
    setStatusMessage(null);

    // Freeze complete snapshot so continuing to edit never alters the active export
    const projectSnap = {
      id: currentProject.id,
      title: currentProject.title,
      fileName: currentProject.fileName,
      aspectRatio: currentProject.aspectRatio,
      durationSec: totalTimelineDuration || currentProject.durationSec || 0,
      thumbnailDataUrl: currentProject.thumbnailDataUrl,
      style: currentProject.style,
      segments: currentProject.segments.map((s) => ({ ...s })),
    };
    const editSnap: VideoEditConfig = {
      ...currentEdit,
      watermarkRegions: currentEdit.watermarkRegions ? [...currentEdit.watermarkRegions] : undefined,
      watermarkStrokes: currentEdit.watermarkStrokes
        ? currentEdit.watermarkStrokes.map((st) => ({ ...st, points: [...st.points] }))
        : undefined,
      overlays: currentEdit.overlays ? currentEdit.overlays.map((o) => ({ ...o })) : [],
    };
    const q = editSnap.exportQuality || (editSnap.upscaleExport ? '1080p' : 'original');
    const fallbackRatio = projectSnap.aspectRatio && projectSnap.aspectRatio > 0 ? projectSnap.aspectRatio : 16 / 9;
    const refW =
      sourceVideoDims?.width && sourceVideoDims.width > 0
        ? sourceVideoDims.width
        : fallbackRatio >= 1
          ? 1280
          : Math.round(1280 * fallbackRatio);
    const refH =
      sourceVideoDims?.height && sourceVideoDims.height > 0
        ? sourceVideoDims.height
        : fallbackRatio >= 1
          ? Math.round(1280 / fallbackRatio)
          : 1280;
    const outDims = getOutputDimensions(refW, refH, editSnap.aspectRatio || 'original', q);
    const hasWm = Boolean(
      (editSnap.watermarkStrokes && editSnap.watermarkStrokes.length > 0) ||
        (editSnap.watermarkRegions && editSnap.watermarkRegions.length > 0),
    );
    const baseTag = hasWm ? 'clean' : 'enhanced';
    const fileTag = q === 'original' ? baseTag : `${baseTag}-${q}`;

    const primaryUrlSnap = activeClipUrl || mediaUrl;
    const primaryBlobSnap = activeMediaFile;
    const clipEntriesSnap = timelineOffsets
      .map((entry) => {
        const url =
          clipUrls[entry.clip.id] || (entry.clip.id === projectSnap.id ? mediaUrl || '' : '');
        const blob =
          clipBlobsRef.current[entry.clip.id] ||
          (entry.clip.id === projectSnap.id ? activeMediaFile : null);
        return {
          url,
          blob,
          trimStartSec: entry.clip.trimStartSec,
          trimEndSec: entry.clip.trimEndSec,
          durationSec: entry.clip.durationSec,
        };
      })
      .filter((c) => Boolean(c.url));

    const jobId = `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const controller = new AbortController();
    exportAbortRefs.current.set(jobId, controller);

    const newJob: ExportJob = {
      id: jobId,
      projectId: projectSnap.id,
      title: projectSnap.title,
      fileName: `${slugifyTitle(projectSnap.title)}-${fileTag}.mp4`,
      mediaKind: 'video',
      mimeType: 'video/mp4',
      ext: 'mp4',
      status: 'processing',
      progress: 1,
      statusLabel: hasWm ? `Removing watermark · ${q}` : `Rendering ${outDims.width}×${outDims.height}`,
      width: outDims.width,
      height: outDims.height,
      qualityLabel: q,
      durationSec: projectSnap.durationSec,
      thumbnailDataUrl: projectSnap.thumbnailDataUrl,
      captionText: projectSnap.segments.length > 0 ? buildTxtContent(projectSnap.segments) : undefined,
      createdAt: new Date().toISOString(),
    };

    setExportJobs((prev) => [newJob, ...prev]);
    setSelectedExportJobId(jobId);
    setActiveSheet(null);
    setActiveView('exports');

    void (async () => {
      const ownedUrls: string[] = [];
      try {
        let isolatedMediaUrl = primaryUrlSnap;
        let isolatedClips: { url: string; trimStartSec?: number; trimEndSec?: number; durationSec?: number }[] | undefined;

        if (clipEntriesSnap.length > 1) {
          isolatedClips = [];
          for (const c of clipEntriesSnap) {
            const snap = await snapshotBlobUrl(c.url, c.blob);
            if (snap.own) ownedUrls.push(snap.url);
            isolatedClips.push({
              url: snap.url,
              trimStartSec: c.trimStartSec,
              trimEndSec: c.trimEndSec,
              durationSec: c.durationSec,
            });
          }
          isolatedMediaUrl = isolatedClips[0].url;
        } else {
          const snap = await snapshotBlobUrl(primaryUrlSnap, primaryBlobSnap);
          if (snap.own) ownedUrls.push(snap.url);
          isolatedMediaUrl = snap.url;
        }

        if (controller.signal.aborted) {
          throw new Error('Export cancelled.');
        }

        const { blob, ext } = await exportBurnedInVideo({
          mediaUrl: isolatedMediaUrl,
          clips: isolatedClips,
          segments: projectSnap.segments,
          style: projectSnap.style,
          edit: editSnap,
          fileName: projectSnap.fileName,
          onProgress: (pct) => {
            updateExportJob(jobId, {
              progress: pct,
              statusLabel:
                pct >= 98
                  ? 'Finalizing file…'
                  : hasWm
                    ? `Removing watermark · ${q}`
                    : `Rendering ${outDims.width}×${outDims.height}`,
            });
          },
          signal: controller.signal,
        });

        const blobUrl = URL.createObjectURL(blob);
        updateExportJob(jobId, {
          status: 'ready',
          progress: 100,
          statusLabel: 'Ready to download & share',
          ext,
          mimeType: blob.type || (ext === 'webm' ? 'video/webm' : 'video/mp4'),
          fileName: `${slugifyTitle(projectSnap.title)}-${fileTag}.${ext}`,
          sizeBytes: blob.size,
          blob,
          blobUrl,
        });
      } catch (err) {
        if (controller.signal.aborted || (err instanceof Error && err.message === 'Export cancelled.')) {
          updateExportJob(jobId, { status: 'cancelled', statusLabel: 'Cancelled' });
        } else {
          updateExportJob(jobId, {
            status: 'error',
            statusLabel: 'Export failed',
            errorMessage: err instanceof Error ? err.message : 'Export failed.',
          });
        }
      } finally {
        exportAbortRefs.current.delete(jobId);
        for (const u of ownedUrls) {
          URL.revokeObjectURL(u);
        }
      }
    })();
  }, [
    currentProject,
    mediaUrl,
    activeClipUrl,
    activeMediaFile,
    timelineOffsets,
    clipUrls,
    totalTimelineDuration,
    currentEdit,
    sourceVideoDims,
    updateExportJob,
  ]);

  const startBackgroundSeparateVideoExport = useCallback(() => {
    if (!currentProject || !mediaUrl || currentProject.mediaKind !== 'video' || timelineOffsets.length < 2) {
      startBackgroundVideoExport();
      return;
    }
    if (mediaRef.current) mediaRef.current.pause();
    setErrorMessage(null);
    setStatusMessage(null);

    const projectSnap = {
      id: currentProject.id,
      title: currentProject.title,
      fileName: currentProject.fileName,
      aspectRatio: currentProject.aspectRatio,
      thumbnailDataUrl: currentProject.thumbnailDataUrl,
      style: currentProject.style,
      segments: currentProject.segments.map((s) => ({ ...s })),
    };
    const editSnap: VideoEditConfig = {
      ...currentEdit,
      watermarkRegions: currentEdit.watermarkRegions ? [...currentEdit.watermarkRegions] : undefined,
      watermarkStrokes: currentEdit.watermarkStrokes
        ? currentEdit.watermarkStrokes.map((st) => ({ ...st, points: [...st.points] }))
        : undefined,
      overlays: currentEdit.overlays ? currentEdit.overlays.map((o) => ({ ...o })) : [],
    };
    const q = editSnap.exportQuality || (editSnap.upscaleExport ? '1080p' : 'original');
    const fallbackRatio = projectSnap.aspectRatio && projectSnap.aspectRatio > 0 ? projectSnap.aspectRatio : 16 / 9;
    const refW =
      sourceVideoDims?.width && sourceVideoDims.width > 0
        ? sourceVideoDims.width
        : fallbackRatio >= 1
          ? 1280
          : Math.round(1280 * fallbackRatio);
    const refH =
      sourceVideoDims?.height && sourceVideoDims.height > 0
        ? sourceVideoDims.height
        : fallbackRatio >= 1
          ? Math.round(1280 / fallbackRatio)
          : 1280;
    const outDims = getOutputDimensions(refW, refH, editSnap.aspectRatio || 'original', q);
    const qTag = q === 'original' ? 'snapyflow' : `snapyflow-${q}`;

    const tasks = timelineOffsets
      .map((entry, idx) => {
        const url =
          clipUrls[entry.clip.id] || (entry.clip.id === projectSnap.id ? mediaUrl || '' : '');
        const blob =
          clipBlobsRef.current[entry.clip.id] ||
          (entry.clip.id === projectSnap.id ? activeMediaFile : null);
        const start = entry.globalStart;
        const end = entry.globalEnd;
        const span = Math.max(0.1, end - start);
        const slicedSegs = projectSnap.segments
          .filter((s) => s.end > start && s.start < end)
          .map((s) => ({
            ...s,
            start: Math.max(0, s.start - start),
            end: Math.min(span, s.end - start),
            words: s.words?.map((w) => ({
              ...w,
              start: Math.max(0, w.start - start),
              end: Math.min(span, w.end - start),
            })),
          }));
        const jobId = `exp-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
        const job: ExportJob = {
          id: jobId,
          projectId: projectSnap.id,
          title: `${projectSnap.title} · Clip ${idx + 1}`,
          fileName: `${slugifyTitle(projectSnap.title)}-clip-${idx + 1}-${qTag}.mp4`,
          mediaKind: 'video',
          mimeType: 'video/mp4',
          ext: 'mp4',
          status: 'processing',
          progress: 0,
          statusLabel: idx === 0 ? 'Preparing…' : 'Queued',
          width: outDims.width,
          height: outDims.height,
          qualityLabel: q,
          durationSec: span,
          thumbnailDataUrl: entry.clip.thumbnailDataUrl || projectSnap.thumbnailDataUrl,
          captionText: slicedSegs.length > 0 ? buildTxtContent(slicedSegs) : undefined,
          createdAt: new Date().toISOString(),
        };
        const controller = new AbortController();
        exportAbortRefs.current.set(jobId, controller);
        return {
          idx,
          jobId,
          job,
          controller,
          url,
          blob,
          trimStartSec: entry.clip.trimStartSec,
          trimEndSec: entry.clip.trimEndSec,
          durationSec: entry.clip.durationSec,
          slicedSegs,
        };
      })
      .filter((t) => Boolean(t.url));

    if (tasks.length === 0) return;

    setExportJobs((prev) => [...tasks.map((t) => t.job), ...prev]);
    setSelectedExportJobId(tasks[0].jobId);
    setActiveSheet(null);
    setActiveView('exports');

    void (async () => {
      for (const task of tasks) {
        if (task.controller.signal.aborted) {
          updateExportJob(task.jobId, { status: 'cancelled', statusLabel: 'Cancelled' });
          exportAbortRefs.current.delete(task.jobId);
          continue;
        }
        let ownedUrl: string | null = null;
        try {
          updateExportJob(task.jobId, { progress: 1, statusLabel: `Rendering clip ${task.idx + 1}…` });
          const snap = await snapshotBlobUrl(task.url, task.blob);
          if (snap.own) ownedUrl = snap.url;

          const { blob, ext } = await exportBurnedInVideo({
            mediaUrl: snap.url,
            clips: [
              {
                url: snap.url,
                trimStartSec: task.trimStartSec,
                trimEndSec: task.trimEndSec,
                durationSec: task.durationSec,
              },
            ],
            segments: task.slicedSegs,
            style: projectSnap.style,
            edit: editSnap,
            fileName: `${projectSnap.title}-clip-${task.idx + 1}`,
            onProgress: (pct) => {
              updateExportJob(task.jobId, {
                progress: pct,
                statusLabel: pct >= 98 ? 'Finalizing file…' : `Rendering clip ${task.idx + 1} · ${q}`,
              });
            },
            signal: task.controller.signal,
          });
          const blobUrl = URL.createObjectURL(blob);
          updateExportJob(task.jobId, {
            status: 'ready',
            progress: 100,
            statusLabel: 'Ready to download & share',
            ext,
            mimeType: blob.type || (ext === 'webm' ? 'video/webm' : 'video/mp4'),
            fileName: `${slugifyTitle(projectSnap.title)}-clip-${task.idx + 1}-${qTag}.${ext}`,
            sizeBytes: blob.size,
            blob,
            blobUrl,
          });
        } catch (err) {
          if (
            task.controller.signal.aborted ||
            (err instanceof Error && err.message === 'Export cancelled.')
          ) {
            updateExportJob(task.jobId, { status: 'cancelled', statusLabel: 'Cancelled' });
          } else {
            updateExportJob(task.jobId, {
              status: 'error',
              statusLabel: 'Export failed',
              errorMessage: err instanceof Error ? err.message : 'Export failed.',
            });
          }
        } finally {
          exportAbortRefs.current.delete(task.jobId);
          if (ownedUrl) URL.revokeObjectURL(ownedUrl);
        }
      }
    })();
  }, [
    currentProject,
    mediaUrl,
    activeMediaFile,
    timelineOffsets,
    clipUrls,
    currentEdit,
    sourceVideoDims,
    startBackgroundVideoExport,
    updateExportJob,
  ]);

  const handleDirectEnhanceExport = useCallback(() => {
    startBackgroundVideoExport();
  }, [startBackgroundVideoExport]);

  const activeExportJobs = useMemo(
    () => exportJobs.filter((j) => j.status === 'processing'),
    [exportJobs],
  );
  const activeExportPct = useMemo(() => {
    if (activeExportJobs.length === 0) return 0;
    const sum = activeExportJobs.reduce((acc, j) => acc + j.progress, 0);
    return Math.round(sum / activeExportJobs.length);
  }, [activeExportJobs]);

  const handleSelectMultipleMedia = useCallback(
    async (files: File[], target: 'enhance' | 'captions' | 'watermark' = 'captions') => {
      if (!files || files.length === 0) return;

      const isImgFile = (f: File) =>
        f.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(f.name);
      const isVidFile = (f: File) =>
        f.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|avi)$/i.test(f.name);

      const first = files[0];
      // Clear previous photo batch URLs
      batchImagesRef.current.forEach((item) => {
        if (item.url && item.url !== mediaUrl) URL.revokeObjectURL(item.url);
      });
      setBatchImages([]);
      setActiveBatchId(null);

      // Multi-photo batch mode
      if (isImgFile(first)) {
        const imgs = files.filter(isImgFile);
        await handleSelectMedia(imgs[0], target);
        const items: BatchImageItem[] = imgs.map((f, idx) => ({
          id: `img-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          name: f.name.replace(/\.[^.]+$/, ''),
          url: URL.createObjectURL(f),
        }));
        setBatchImages(items);
        if (items[0]) {
          setActiveBatchId(items[0].id);
          setMediaUrl(items[0].url);
        }
        return;
      }

      // Single or multi-video import
      const vids = files.filter(isVidFile);
      if (vids.length > 1) {
        await handleSelectMedia(vids[0], target);
        const extraFiles = vids.slice(1);
        const extraClips: TimelineClip[] = [];
        const extraUrlMap: Record<string, string> = {};
        const projId = latestProjectRef.current?.id;

        for (const file of extraFiles) {
          const clipId = `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
          const url = URL.createObjectURL(file);
          extraUrlMap[clipId] = url;
          clipBlobsRef.current[clipId] = file;
          if (projId) void saveClipBlob(projId, clipId, file, file.name);
          const preview = await captureVideoPreview(file);
          extraClips.push({
            id: clipId,
            fileName: file.name,
            durationSec: preview.durationSec || 0,
            thumbnailDataUrl: preview.thumbnailDataUrl,
            aspectRatio: preview.aspectRatio,
          });
        }

        setClipUrls((prev) => ({ ...prev, ...extraUrlMap }));
        setCurrentProject((cur) => {
          if (!cur || cur.id !== projId) return cur;
          const base = getEffectiveClips(cur, 0);
          const nextClips = [...base, ...extraClips];
          const nextTotal = buildClipTimelineOffsets(nextClips).totalDuration;
          const updated = {
            ...cur,
            clips: nextClips,
            durationSec: nextTotal || cur.durationSec,
          };
          setSavedProjects((prev) => [updated, ...prev.filter((p) => p.id !== cur.id)]);
          void saveProjectToVault(updated);
          return updated;
        });
        setStatusMessage(`Loaded ${vids.length} clips into timeline!`);
        window.setTimeout(() => setStatusMessage(null), 2600);
        return;
      }

      await handleSelectMedia(first, target);
    },
    [handleSelectMedia, mediaUrl],
  );

  const handleAddBatchImages = useCallback((files: File[]) => {
    const imgs = files.filter(
      (f) => f.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(f.name),
    );
    if (imgs.length === 0) return;
    const added: BatchImageItem[] = imgs.map((f, idx) => ({
      id: `img-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      name: f.name.replace(/\.[^.]+$/, ''),
      url: URL.createObjectURL(f),
    }));
    setBatchImages((prev) => {
      const next = [...prev, ...added];
      if (!activeBatchId && next[0]) setActiveBatchId(next[0].id);
      return next;
    });
  }, [activeBatchId]);

  const handleSelectBatchImage = useCallback((id: string) => {
    const found = batchImagesRef.current.find((item) => item.id === id);
    if (!found) return;
    setActiveBatchId(id);
    setMediaUrl(found.url);
    if (currentProject) {
      setCurrentProject({ ...currentProject, title: found.name });
    }
  }, [currentProject]);

  const handleRemoveBatchImage = useCallback((id: string) => {
    setBatchImages((prev) => {
      if (prev.length <= 1) return prev;
      const idx = prev.findIndex((i) => i.id === id);
      const removed = prev[idx];
      if (removed?.url) URL.revokeObjectURL(removed.url);
      const next = prev.filter((i) => i.id !== id);
      if (activeBatchId === id && next.length > 0) {
        const pick = next[Math.min(idx, next.length - 1)];
        setActiveBatchId(pick.id);
        setMediaUrl(pick.url);
      }
      return next;
    });
  }, [activeBatchId]);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--fg)]">
      <input
        ref={globalFileInputRef}
        type="file"
        multiple
        accept="video/*,image/*,audio/*,.mp4,.mov,.webm,.mkv,.jpg,.jpeg,.png,.webp,.mp3,.wav,.m4a"
        className="sr-only"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) void handleSelectMultipleMedia(files, preferredToolRef.current);
          e.target.value = '';
          e.target.accept = 'video/*,image/*,audio/*,.mp4,.mov,.webm,.mkv,.jpg,.jpeg,.png,.webp,.mp3,.wav,.m4a';
        }}
      />

      <DesktopSidebar
        activeView={activeView}
        creationsCount={savedProjects.length}
        hasActiveProject={Boolean(currentProject)}
        onNavigate={setActiveView}
        onTriggerImport={() => {
          if (globalFileInputRef.current) {
            globalFileInputRef.current.accept = 'video/*,image/*,audio/*,.mp4,.mov,.webm,.mkv,.jpg,.jpeg,.png,.webp,.mp3,.wav,.m4a';
            globalFileInputRef.current.click();
          }
        }}
      />

      <div
        className={`flex flex-col lg:pl-[244px] ${
          showEditor ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
        }`}
      >
        <TopAppBar
          activeView={activeView}
          hasActiveProject={Boolean(currentProject)}
          exportJobCount={exportJobs.length}
          activeExportCount={activeExportJobs.length}
          activeExportPct={activeExportPct}
          onNavigate={setActiveView}
        />

        <main
          className={`flex-1 ${
            showEditor ? 'min-h-0 overflow-hidden pb-0' : 'pb-24 lg:pb-8'
          }`}
        >
          {activeView === 'home' && (
            <HomeShowcase
              onOpenEnhancer={() => {
                preferredToolRef.current = 'enhance';
                setPreferredTool('enhance');
                if (globalFileInputRef.current) {
                  globalFileInputRef.current.accept = 'video/*,image/*,.mp4,.mov,.webm,.mkv,.jpg,.jpeg,.png,.webp';
                  globalFileInputRef.current.value = '';
                  globalFileInputRef.current.click();
                } else {
                  setActiveView('edits');
                }
              }}
              onOpenCaptions={() => {
                preferredToolRef.current = 'captions';
                setPreferredTool('captions');
                if (globalFileInputRef.current) {
                  globalFileInputRef.current.accept = 'video/*,audio/*,.mp4,.mov,.webm,.mkv,.mp3,.wav,.m4a';
                  globalFileInputRef.current.value = '';
                  globalFileInputRef.current.click();
                } else {
                  setActiveView('edits');
                }
              }}
              onOpenWatermark={() => {
                preferredToolRef.current = 'watermark';
                setPreferredTool('watermark');
                if (globalFileInputRef.current) {
                  globalFileInputRef.current.accept = 'video/*,image/*,.mp4,.mov,.webm,.mkv,.jpg,.jpeg,.png,.webp';
                  globalFileInputRef.current.value = '';
                  globalFileInputRef.current.click();
                } else {
                  setActiveView('edits');
                }
              }}
            />
          )}

          {activeView === 'creations' && (
            <CreationsView
              projects={savedProjects}
              onOpen={(proj) => void handleOpenCreation(proj)}
              onToggleSave={handleToggleSaveProject}
              onDelete={handleDeleteCreation}
              onDeleteMany={handleDeleteManyCreations}
              onImportNew={() => {
                setCurrentProject(null);
                setActiveMediaFile(null);
                setActiveView('edits');
              }}
            />
          )}

          {activeView === 'settings' && (
            <SettingsView
              settings={settings}
              projectCount={savedProjects.length}
              savedCount={pinnedCount}
              onChangeSettings={handleUpdateSettings}
              onClearAllProjects={handleClearAll}
            />
          )}

          {activeView === 'exports' && (
            <ExportPage
              jobs={exportJobs}
              selectedJobId={selectedExportJobId}
              onSelectJob={setSelectedExportJobId}
              onCancelJob={handleCancelExportJob}
              onDeleteJob={handleDeleteExportJob}
              onDeleteJobs={handleDeleteExportJobs}
              onClearFinished={handleClearFinishedExports}
              onBackToEditor={() => setActiveView(currentProject ? 'edits' : 'home')}
            />
          )}

          {activeView === 'edits' && !showEditor && (
            <EditsImportStage
              preferredTool={preferredTool}
              errorMessage={errorMessage}
              onSelectMedia={(files, target) => void handleSelectMultipleMedia(files, target)}
              onDismissError={() => setErrorMessage(null)}
            />
          )}

          {/* Dedicated Image Enhancer Workspace */}
          {isImageEditor && currentProject && (
            <div className="animate-panel-in mx-auto flex h-full w-full max-w-[1260px] flex-col overflow-hidden px-3 pt-2 pb-16 sm:px-6 lg:px-8 lg:pb-4">
              <div className="mb-2 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-divider)] pb-2">
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentProject(null);
                      setActiveMediaFile(null);
                      setSourceVideoDims(null);
                      setBatchImages([]);
                      setActiveBatchId(null);
                      void setActiveProjectId(null);
                    }}
                    className="neo-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-lg cursor-pointer"
                    aria-label="Back to import"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="text"
                    value={currentProject.title}
                    aria-label="Photo title"
                    onChange={(e) => persistProject({ ...currentProject, title: e.target.value })}
                    className="w-full max-w-[200px] truncate bg-transparent font-display text-xs font-bold text-[var(--fg)] focus:outline-none sm:text-sm"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleSaveProject(currentProject.id)}
                  className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer ${
                    currentProject.isSaved ? 'accent-icon-btn' : 'neo-btn text-[var(--fg)]'
                  }`}
                >
                  <Bookmark className={`h-3.5 w-3.5 ${currentProject.isSaved ? 'fill-current' : ''}`} />
                  <span className="hidden sm:inline">{currentProject.isSaved ? 'Pinned' : 'Pin'}</span>
                </button>
              </div>
              <ImageEnhancerStage
                title={currentProject.title}
                imageUrl={mediaUrl}
                previewImage={currentProject.thumbnailDataUrl}
                edit={currentEdit}
                initialTab={preferredTool === 'watermark' ? 'watermark' : 'enhance'}
                batchImages={batchImages}
                activeBatchId={activeBatchId}
                onSelectBatchImage={handleSelectBatchImage}
                onAddBatchImages={handleAddBatchImages}
                onRemoveBatchImage={handleRemoveBatchImage}
                onChangeEdit={handleUpdateEdit}
                onImageExported={handleImageExported}
              />
            </div>
          )}

          {/* Clean Full-Video Editor: ONLY full video + minimal corner buttons + bottom bar */}
          {isVideoOrAudioEditor && currentProject && (
            <div
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes('Files')) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                }
              }}
              onDrop={(e) => {
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && currentProject.mediaKind === 'video') {
                  e.preventDefault();
                  void handleAddClips(Array.from(e.dataTransfer.files));
                }
              }}
              className="relative flex h-full w-full flex-col overflow-hidden bg-[var(--bg)] pb-16"
            >
              {/* Minimal Floating Corner Controls (zero clutter!) */}
              <div className="pointer-events-none fixed left-3 right-3 top-[72px] z-20 flex items-center justify-between lg:left-[258px] lg:right-5">
                <button
                  type="button"
                  onClick={() => {
                    if (mediaRef.current) mediaRef.current.pause();
                    setCurrentProject(null);
                    setActiveMediaFile(null);
                    setSourceVideoDims(null);
                    setActiveSheet(null);
                    void setActiveProjectId(null);
                  }}
                  className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:bg-black/75 cursor-pointer"
                  aria-label="Back to import"
                  title="Import another file"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>

                <div className="pointer-events-auto flex items-center gap-1.5">
                  {justAutoSaved && (
                    <span className="inline-flex h-8 items-center gap-1 rounded-full bg-black/55 px-2.5 text-[10.5px] font-medium text-emerald-300 backdrop-blur-md">
                      <Check className="h-3 w-3" />
                      Saved
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={historyPast.length === 0}
                    onClick={handleUndo}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:bg-black/75 disabled:opacity-35 cursor-pointer"
                    aria-label="Undo"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={historyFuture.length === 0}
                    onClick={handleRedo}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:bg-black/75 disabled:opacity-35 cursor-pointer"
                    aria-label="Redo"
                  >
                    <Redo2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleSheet('export')}
                    aria-pressed={activeSheet === 'export'}
                    className="snapy-gradient-btn inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Export
                  </button>
                </div>
              </div>

              {/* Compact inline status toasts only when active */}
              {(chunkBanner || statusMessage || errorMessage || isAiBusy) && (
                <div className="pointer-events-none fixed left-3 right-3 top-[118px] z-40 flex flex-col items-center gap-1.5 lg:left-[258px]">
                  {chunkBanner && (
                    <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-black/80 px-3.5 py-1.5 text-[11px] font-medium text-white backdrop-blur-md">
                      <Loader2 className="h-3 w-3 animate-spin text-[#A78BFA]" />
                      {chunkBanner}
                    </div>
                  )}
                  {isAiBusy && (
                    <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-black/80 px-3.5 py-1.5 text-[11px] font-medium text-white backdrop-blur-md">
                      <Loader2 className="h-3 w-3 animate-spin text-[#38BDF8]" />
                      Updating captions…
                    </div>
                  )}
                  {statusMessage && !errorMessage && (
                    <div
                      role="status"
                      className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-950/90 px-3.5 py-1.5 text-[11px] font-semibold text-emerald-100 backdrop-blur-md"
                    >
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      {statusMessage}
                    </div>
                  )}
                  {errorMessage && (
                    <div
                      role="alert"
                      className="pointer-events-auto flex max-w-md items-center gap-2 rounded-2xl border border-red-400/40 bg-red-950/90 px-3.5 py-2 text-[11px] text-red-100 backdrop-blur-md"
                    >
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />
                      <span className="line-clamp-2">{errorMessage}</span>
                      <button
                        type="button"
                        onClick={() => setErrorMessage(null)}
                        className="ml-1 shrink-0 underline cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Full-Screen Video Stage (stays 100% locked in place!) */}
              <div className="flex min-h-0 flex-1 flex-col sm:p-2 lg:p-3">
                <VideoStage
                  fullStage
                  mediaUrl={activeClipUrl}
                  mediaKind={currentProject.mediaKind === 'audio' ? 'audio' : 'video'}
                  title={currentProject.title}
                  mediaRef={mediaRef}
                  currentTime={currentTime}
                  duration={totalTimelineDuration}
                  isPlaying={isPlaying}
                  isMuted={isMuted}
                  playbackRate={playbackRate}
                  activeSegment={displaySegment}
                  style={previewStyle}
                  edit={currentEdit}
                  sourceAspectRatio={
                    sourceVideoDims && sourceVideoDims.width > 0 && sourceVideoDims.height > 0
                      ? sourceVideoDims.width / sourceVideoDims.height
                      : activeClipEntry?.clip.aspectRatio || currentProject.aspectRatio
                  }
                  compareEnhance={compareEnhance}
                  onTogglePlay={handleTogglePlay}
                  onSeek={handleSeek}
                  onToggleMute={handleToggleMute}
                  onChangeSpeed={handleChangeSpeed}
                  onAttachMedia={(f) => void handleAttachMedia(f)}
                  onTimeUpdate={(localT) => {
                    if (activeClipEntry && timelineOffsets.length > 1) {
                      setCurrentTime(
                        activeClipEntry.globalStart +
                          Math.max(0, localT - activeClipEntry.localStart),
                      );
                    } else {
                      setCurrentTime(localT);
                    }
                  }}
                  onDurationChange={(dur) => {
                    if (dur > 0) {
                      if (activeClipEntry && Math.abs((activeClipEntry.clip.durationSec || 0) - dur) > 0.4) {
                        const base = getEffectiveClips(currentProject, dur);
                        const nextClips = base.map((c) =>
                          c.id === activeClipEntry.clip.id ? { ...c, durationSec: dur } : c,
                        );
                        const nextTotal = buildClipTimelineOffsets(nextClips).totalDuration;
                        setDuration(nextTotal || dur);
                        persistProject({
                          ...currentProject,
                          clips: currentProject.mediaKind === 'video' ? nextClips : currentProject.clips,
                          durationSec: nextTotal || dur,
                        });
                      } else if (timelineOffsets.length <= 1) {
                        setDuration(dur);
                        if (Math.abs((currentProject.durationSec || 0) - dur) > 0.5) {
                          persistProject({ ...currentProject, durationSec: dur });
                        }
                      }
                    }
                  }}
                  onPlayStateChange={setIsPlaying}
                  onMediaDimensions={setSourceVideoDims}
                  onCaptureCover={handleCaptureCover}
                  onBackdropClick={() => {
                    if (activeSheet !== 'watermark') setActiveSheet(null);
                  }}
                  showWatermarkEditor={activeSheet === 'watermark'}
                  compareWatermark={compareWatermark}
                  onToggleWatermark={() => handleToggleSheet('watermark')}
                  onEnded={handleClipEnded}
                  onMediaLoaded={handleMediaLoaded}
                  onChangeWatermarkStrokes={(next) =>
                    handleUpdateEdit({
                      ...currentEdit,
                      watermarkStrokes: next,
                      watermarkRegions: [],
                    })
                  }
                />
              </div>

              {/* Always-Visible Multi-Clip Filmstrip Timeline (add, reorder, replace, remove clips) */}
              {currentProject.mediaKind === 'video' && (
                <ClipTimelineStrip
                  clips={effectiveClips}
                  activeClipId={activeClipEntry?.clip.id ?? null}
                  totalDurationSec={totalTimelineDuration}
                  onSelectClip={handleSelectClip}
                  onAddClips={(files) => void handleAddClips(files)}
                  onMoveClip={handleMoveClip}
                  onReplaceClip={(clipId, file) => void handleReplaceClip(clipId, file)}
                  onDeleteClip={handleDeleteClip}
                />
              )}

              {/* Ultra-Slim Watermark Bar (normal flex flow -> 100% of video stays completely visible!) */}
              {activeSheet === 'watermark' && (() => {
                const strokes = currentEdit.watermarkStrokes || [];
                const hasWm =
                  strokes.length > 0 ||
                  Boolean(currentEdit.watermarkRegions && currentEdit.watermarkRegions.length > 0);
                const brushSize = currentEdit.watermarkBrushSize ?? 7;
                const dotPx = Math.max(8, Math.min(24, Math.round(brushSize * 1.15)));
                return (
                  <div
                    role="toolbar"
                    aria-label="Watermark Remover controls"
                    className="shrink-0 border-t border-[var(--border-divider)] bg-[var(--surface)]/95 px-2.5 py-2 backdrop-blur-md sm:px-4"
                  >
                    <div className="mx-auto flex max-w-2xl items-center gap-2">
                      {isEnhancingExport ? (
                        <>
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#7C3AED]" />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between text-[10.5px] font-medium text-[var(--fg)]">
                              <span>Removing watermark…</span>
                              <span className="font-mono tabular-nums font-semibold">{enhanceExportPct}%</span>
                            </div>
                            <div className="neo-inset-sm h-1.5 w-full overflow-hidden rounded-full">
                              <div
                                className="snapy-gradient-fill h-full rounded-full transition-all duration-200"
                                style={{ width: `${enhanceExportPct}%` }}
                              />
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => enhanceAbortRef.current?.abort()}
                            className="neo-btn shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          {/* Live circle size dot + compact slider */}
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-elevated)]">
                              <span
                                aria-hidden="true"
                                className="rounded-full border-2 border-[#7C3AED] bg-[#7C3AED]/25 transition-all duration-100"
                                style={{ width: dotPx, height: dotPx }}
                              />
                            </div>
                            <input
                              type="range"
                              min={2}
                              max={24}
                              step={1}
                              value={brushSize}
                              aria-label="Circular brush size"
                              onChange={(e) =>
                                handleUpdateEdit({
                                  ...currentEdit,
                                  watermarkBrushSize: Number(e.target.value),
                                })
                              }
                              className="snapy-range min-w-[68px] flex-1 cursor-pointer"
                            />
                            <span className="hidden w-7 shrink-0 text-right font-mono text-[10.5px] tabular-nums text-[var(--fg-muted)] sm:inline">
                              {brushSize}%
                            </span>
                          </div>

                          {/* Small icon-only controls: Compare, Undo, Clear */}
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={!hasWm}
                              onClick={() => setCompareWatermark((v) => !v)}
                              aria-label="Compare original"
                              title="Show original"
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-35 cursor-pointer ${
                                compareWatermark ? 'snapy-gradient-btn' : 'neo-btn text-[var(--fg-muted)]'
                              }`}
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={strokes.length === 0}
                              onClick={() =>
                                handleUpdateEdit({
                                  ...currentEdit,
                                  watermarkStrokes: strokes.slice(0, -1),
                                })
                              }
                              aria-label="Undo last mark"
                              title="Undo"
                              className="neo-btn inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--fg-muted)] disabled:opacity-35 cursor-pointer"
                            >
                              <Undo2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={!hasWm}
                              onClick={() =>
                                handleUpdateEdit({
                                  ...currentEdit,
                                  watermarkStrokes: [],
                                  watermarkRegions: [],
                                })
                              }
                              aria-label="Clear marks"
                              title="Clear"
                              className="neo-btn inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:text-red-500 disabled:opacity-35 cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          {/* Compact Remove Watermark action */}
                          <button
                            type="button"
                            disabled={!mediaUrl || currentProject.mediaKind !== 'video' || !hasWm}
                            onClick={() => void handleDirectEnhanceExport()}
                            className="snapy-gradient-btn inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[11px] font-semibold whitespace-nowrap disabled:opacity-45 cursor-pointer"
                          >
                            <Eraser className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Remove</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setActiveSheet(null)}
                            aria-label="Close watermark bar"
                            className="neo-btn inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--fg-muted)] cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Half-Height Bottom Sheet Drawer (for Captions, Enhance, Export only — never blocks Watermark!) */}
              {activeSheet && activeSheet !== 'watermark' && (
                <div
                  role="dialog"
                  aria-label={
                    activeSheet === 'captions'
                      ? 'Captions'
                      : activeSheet === 'enhance'
                        ? 'Enhance'
                        : 'Export'
                  }
                  className="animate-sheet-up fixed inset-x-0 bottom-16 z-30 mx-auto flex h-[46dvh] max-h-[430px] min-h-[280px] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-[var(--border-soft)] bg-[var(--surface)]/95 shadow-[0_-10px_36px_rgba(10,14,28,0.22)] backdrop-blur-xl lg:left-[244px]"
                >
                  {/* Sheet Grab Handle & Compact Header */}
                  <div className="shrink-0 border-b border-[var(--border-divider)] px-3 pt-2 pb-2">
                    <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-[var(--border-divider)]" aria-hidden="true" />

                    <div className="flex items-center justify-between gap-2">
                      {activeSheet === 'captions' ? (
                        /* Strictly ONLY 2 Options: Language & Style */
                        <div className="neo-inset grid grid-cols-2 gap-1 rounded-xl p-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setCaptionSheetTab('language');
                              setShowTranscriptEditor(false);
                            }}
                            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                              captionSheetTab === 'language'
                                ? 'snapy-gradient-btn'
                                : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                            }`}
                          >
                            Language
                          </button>
                          <button
                            type="button"
                            onClick={() => setCaptionSheetTab('style')}
                            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                              captionSheetTab === 'style'
                                ? 'snapy-gradient-btn'
                                : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                            }`}
                          >
                            Style
                          </button>
                        </div>
                      ) : (
                        <h2 className="pl-1 font-display text-xs font-bold uppercase tracking-wide text-[var(--fg)]">
                          {activeSheet === 'enhance' ? 'Enhance Video' : 'Export'}
                        </h2>
                      )}

                      <button
                        type="button"
                        onClick={() => setActiveSheet(null)}
                        aria-label="Close panel"
                        className="neo-btn flex h-8 w-8 items-center justify-center rounded-full text-[var(--fg-muted)] cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Sheet Body */}
                  <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-4">
                    {activeSheet === 'captions' && captionSheetTab === 'language' && (
                      showTranscriptEditor && currentProject.segments.length > 0 ? (
                        <div className="space-y-2.5">
                          <button
                            type="button"
                            onClick={() => setShowTranscriptEditor(false)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7C3AED] hover:underline cursor-pointer"
                          >
                            <ArrowLeft className="h-3 w-3" />
                            Back to Language
                          </button>
                          <TranscriptPanel
                            segments={currentProject.segments}
                            activeSegmentId={activeSegment?.id || null}
                            currentTime={currentTime}
                            duration={duration || currentProject.durationSec}
                            isBusy={isAiBusy}
                            onSeek={handleSeek}
                            onUpdateSegments={handleUpdateSegments}
                            onTranslate={handleTranslate}
                            onReformat={handleReformat}
                          />
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <GenerateCaptionsPanel
                            hideSubmitButton
                            mode={mode}
                            languageHint={languageHint}
                            scriptMode={scriptMode}
                            maxWordsPerCue={maxWordsPerCue}
                            includeSpeakers={includeSpeakers}
                            isProcessing={isProcessing}
                            processingLabel={processingLabel}
                            processingDetail={processingDetail}
                            processingPct={processingPct}
                            hasMedia={Boolean(mediaUrl || activeMediaFile)}
                            onChangeMode={setMode}
                            onChangeLanguage={setLanguageHint}
                            onChangeScriptMode={setScriptMode}
                            onChangeMaxWords={setMaxWordsPerCue}
                            onChangeIncludeSpeakers={setIncludeSpeakers}
                            onGenerate={() => void handleStartCaptioning()}
                          />

                          {currentProject.segments.length > 0 && !isProcessing && (
                            <button
                              type="button"
                              onClick={() => setShowTranscriptEditor(true)}
                              className="neo-btn flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-[11.5px] font-semibold text-[var(--fg)] cursor-pointer"
                            >
                              <FileText className="h-3.5 w-3.5 text-[#7C3AED]" aria-hidden="true" />
                              Edit captions ({currentProject.segments.length} lines)
                            </button>
                          )}
                        </div>
                      )
                    )}

                    {activeSheet === 'captions' && captionSheetTab === 'style' && (
                      <StylePanel
                        style={currentProject.style}
                        onChange={handleUpdateStyle}
                      />
                    )}

                    {activeSheet === 'enhance' && (
                      <EnhancePanel
                        hideExportButton
                        edit={currentEdit}
                        mediaKind="video"
                        sourceWidth={sourceVideoDims?.width}
                        sourceHeight={sourceVideoDims?.height}
                        durationSec={totalTimelineDuration}
                        previewImage={currentProject.thumbnailDataUrl}
                        compareMode={compareEnhance}
                        isExporting={isEnhancingExport}
                        exportPct={enhanceExportPct}
                        onToggleCompare={() => setCompareEnhance((v) => !v)}
                        onChange={handleUpdateEdit}
                        onExport={() => void handleDirectEnhanceExport()}
                        onCancelExport={() => enhanceAbortRef.current?.abort()}
                      />
                    )}

                    {activeSheet === 'export' && (
                      <ExportPanel
                        project={currentProject}
                        mediaUrl={activeClipUrl || mediaUrl}
                        clips={exportClips.length > 1 ? exportClips : undefined}
                        edit={currentEdit}
                        sourceWidth={sourceVideoDims?.width}
                        sourceHeight={sourceVideoDims?.height}
                        durationSec={totalTimelineDuration}
                        onChangeEdit={handleUpdateEdit}
                        onCaptureCover={handleCaptureCover}
                        onStartBackgroundExport={startBackgroundVideoExport}
                        onStartBackgroundSeparateExport={
                          exportClips.length > 1 ? startBackgroundSeparateVideoExport : undefined
                        }
                      />
                    )}
                  </div>

                  {/* Pinned Always-Visible Generate / Live Progress Footer for Captions (Language & Style) */}
                  {activeSheet === 'captions' && !(captionSheetTab === 'language' && showTranscriptEditor) && (
                    <div className="shrink-0 border-t border-[var(--border-divider)] bg-[var(--surface)] px-3 py-2.5 sm:px-4">
                      {isProcessing ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="flex items-center gap-1.5 font-medium text-[var(--fg)]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7C3AED]" />
                              {processingLabel}
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-[var(--fg)]">
                              {Math.max(10, processingPct)}%
                            </span>
                          </div>
                          <div className="neo-inset-sm h-1.5 w-full overflow-hidden rounded-full">
                            <div
                              className="snapy-gradient-fill h-full rounded-full transition-all duration-200"
                              style={{ width: `${Math.max(10, processingPct)}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!(mediaUrl || activeMediaFile)}
                          onClick={() => void handleStartCaptioning()}
                          className="snapy-gradient-btn flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl px-5 text-xs font-semibold disabled:opacity-45 cursor-pointer"
                        >
                          {currentProject.segments.length > 0 ? 'Regenerate Captions' : 'Generate Captions'}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Pinned Always-Visible Generate Footer for Enhance */}
                  {activeSheet === 'enhance' && (
                    <div className="shrink-0 border-t border-[var(--border-divider)] bg-[var(--surface)] px-3 py-2.5 sm:px-4">
                      {isEnhancingExport ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="flex items-center gap-1.5 font-medium text-[var(--fg)]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7C3AED]" />
                              Generating {currentEdit.exportQuality || 'video'}…
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-[var(--fg)]">
                              {enhanceExportPct}%
                            </span>
                          </div>
                          <div className="neo-inset-sm h-1.5 w-full overflow-hidden rounded-full">
                            <div
                              className="snapy-gradient-fill h-full rounded-full transition-all duration-200"
                              style={{ width: `${enhanceExportPct}%` }}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => enhanceAbortRef.current?.abort()}
                            className="neo-btn inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10.5px] font-medium cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!mediaUrl || currentProject.mediaKind !== 'video'}
                          onClick={() => void handleDirectEnhanceExport()}
                          className="snapy-gradient-btn flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl px-5 text-xs font-semibold disabled:opacity-45 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          Generate
                          {totalTimelineDuration > 0
                            ? ` · ${formatFileSizeShort(
                                estimateVideoExportBytes(
                                  totalTimelineDuration,
                                  currentEdit.exportQuality ||
                                    (currentEdit.upscaleExport ? '1080p' : 'original'),
                                ),
                              )}`
                            : ''}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Bottom Dock: ONLY Captions | Enhance inside video editor; Home | Edits | Creations otherwise */}
      {isVideoOrAudioEditor ? (
        <EditorToolDock
          activeTool={activeSheet}
          onSelectTool={handleToggleSheet}
        />
      ) : (
        <MobileBottomNav activeView={activeView} onNavigate={setActiveView} />
      )}

      <OfflineIndicator />
    </div>
  );
}
