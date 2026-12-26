import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Download, Eraser, Layers, Loader2, Plus, Wand2, X } from 'lucide-react';
import type { ExportQuality, VideoEditConfig, WatermarkStroke } from '../types/captions';
import {
  buildFilterCss,
  buildSharpenKernelMatrix,
  estimateImageExportBytes,
  formatFileSizeShort,
  getEffectiveEnhance,
  getOutputDimensions,
} from '../lib/editDefaults';
import { slugifyTitle } from '../lib/exporters';
import { applyWatermarkRemovalToCanvas } from '../lib/watermarkRemover';
import { EnhancePanel } from './EnhancePanel';
import { WatermarkPanel } from './WatermarkPanel';
import { WatermarkOverlay } from './WatermarkOverlay';

export interface BatchImageItem {
  id: string;
  name: string;
  url: string;
  thumbnailDataUrl?: string;
}

export interface ExportedImagePayload {
  title: string;
  fileName: string;
  blob: Blob;
  mimeType: string;
  ext: string;
  width: number;
  height: number;
  qualityLabel: string;
  openPage?: boolean;
}

interface ImageEnhancerStageProps {
  title: string;
  imageUrl: string | null;
  previewImage?: string;
  edit: VideoEditConfig;
  initialTab?: 'enhance' | 'watermark';
  batchImages?: BatchImageItem[];
  activeBatchId?: string | null;
  onSelectBatchImage?: (id: string) => void;
  onAddBatchImages?: (files: File[]) => void;
  onRemoveBatchImage?: (id: string) => void;
  onChangeEdit: (next: VideoEditConfig) => void;
  onImageExported?: (payload: ExportedImagePayload) => void;
}

export function ImageEnhancerStage({
  title,
  imageUrl,
  previewImage,
  edit,
  initialTab = 'enhance',
  batchImages = [],
  activeBatchId,
  onSelectBatchImage,
  onAddBatchImages,
  onRemoveBatchImage,
  onChangeEdit,
  onImageExported,
}: ImageEnhancerStageProps) {
  const [panelTab, setPanelTab] = useState<'enhance' | 'watermark'>(initialTab);
  const [compareMode, setCompareMode] = useState(true);
  const [compareWatermark, setCompareWatermark] = useState(false);
  const [splitPct, setSplitPct] = useState(50);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [batchProgressLabel, setBatchProgressLabel] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [exportFormat, setExportFormat] = useState<'image/jpeg' | 'image/png'>('image/jpeg');
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const addPhotosRef = useRef<HTMLInputElement | null>(null);
  const wmCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgElRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setPanelTab(initialTab);
  }, [initialTab, imageUrl]);

  useEffect(() => {
    setNaturalSize(null);
    setExportError(null);
    setJustSaved(false);
  }, [imageUrl]);

  const enh = getEffectiveEnhance(edit);
  const sharpenId = 'snapy-img-sharpen';
  const sharpenMatrix = buildSharpenKernelMatrix(enh.sharpness);
  const filterCss = buildFilterCss(edit, {
    sharpenFilterId: enh.sharpness > 4 ? sharpenId : undefined,
  });

  const wmRegions = edit.watermarkRegions || [];
  const wmStrokes: WatermarkStroke[] = edit.watermarkStrokes || [];
  const wmBrushSize = edit.watermarkBrushSize ?? 7;
  const hasAnyWm = wmStrokes.length > 0 || wmRegions.length > 0;
  const hasActiveWm = hasAnyWm && !compareWatermark;

  // Live crisp pixel-inpainted watermark removal canvas preview on photo
  useEffect(() => {
    const canvas = wmCanvasRef.current;
    const img = imgElRef.current;
    if (!hasActiveWm || !canvas || !img || !img.complete || !img.naturalWidth) {
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    const maxW = 960;
    const scale = Math.min(1, maxW / img.naturalWidth);
    const cw = Math.max(2, Math.round(img.naturalWidth * scale));
    const ch = Math.max(2, Math.round(img.naturalHeight * scale));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);
    applyWatermarkRemovalToCanvas(ctx, cw, ch, 0, 0, cw, ch, wmRegions, 'inpaint', 85, wmStrokes);
  }, [hasActiveWm, naturalSize, wmRegions, wmStrokes, imageUrl]);

  const selectedQuality: ExportQuality =
    edit.exportQuality || (edit.upscaleExport ? '1080p' : 'original');
  const outputDims = naturalSize
    ? getOutputDimensions(naturalSize.width, naturalSize.height, 'original', selectedQuality)
    : null;
  const estSizeLabel = outputDims
    ? formatFileSizeShort(estimateImageExportBytes(outputDims.width, outputDims.height, exportFormat))
    : '';

  const handleSelectTab = (next: 'enhance' | 'watermark') => {
    setPanelTab(next);
  };

  const renderAndDownloadOneImage = async (targetUrl: string, targetName: string) => {
    const img = new Image();
    if (/^https?:\/\//i.test(targetUrl)) {
      img.crossOrigin = 'anonymous';
    }
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not load image for export.'));
      img.src = targetUrl;
    });

    const { width: w, height: h } = getOutputDimensions(
      img.naturalWidth,
      img.naturalHeight,
      'original',
      selectedQuality,
    );

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas unavailable.');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.filter = buildFilterCss(edit, { skipSharpenUrl: true });
    ctx.drawImage(img, 0, 0, w, h);

    if (enh.sharpness > 6) {
      const tmp = document.createElement('canvas');
      tmp.width = w;
      tmp.height = h;
      const tCtx = tmp.getContext('2d');
      if (tCtx) {
        tCtx.drawImage(canvas, 0, 0);
        ctx.save();
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = Math.min(0.28, (enh.sharpness / 100) * 0.24);
        ctx.filter = `contrast(${(1.14 + (enh.sharpness / 100) * 0.34).toFixed(2)})`;
        ctx.drawImage(tmp, 0, 0);
        ctx.restore();
      }
    }

    if (hasAnyWm) {
      applyWatermarkRemovalToCanvas(ctx, w, h, 0, 0, w, h, wmRegions, 'inpaint', 85, wmStrokes);
    }

    const ext = exportFormat === 'image/png' ? 'png' : 'jpg';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, exportFormat, exportFormat === 'image/jpeg' ? 0.94 : undefined),
    );
    if (!blob) throw new Error('Export failed. Try PNG or Original quality.');

    const modeTag = hasAnyWm ? 'clean' : 'enhanced';
    const qualitySuffix = selectedQuality === 'original' ? modeTag : `${modeTag}-${selectedQuality}`;
    const fileName = `${slugifyTitle(targetName)}-${qualitySuffix}.${ext}`;
    if (onImageExported) {
      onImageExported({
        title: targetName,
        fileName,
        blob,
        mimeType: exportFormat,
        ext,
        width: w,
        height: h,
        qualityLabel: selectedQuality,
        openPage: true,
      });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1800);
  };

  const handleDownload = async () => {
    if (!imageUrl) {
      setExportError('Please re-attach the photo to generate.');
      return;
    }
    setExportError(null);
    setJustSaved(false);
    setIsExporting(true);
    setBatchProgressLabel(null);
    try {
      await renderAndDownloadOneImage(imageUrl, title);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2600);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Could not generate photo.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportAllSeparate = async () => {
    if (batchImages.length < 2) {
      await handleDownload();
      return;
    }
    setExportError(null);
    setJustSaved(false);
    setIsExporting(true);
    try {
      for (let i = 0; i < batchImages.length; i++) {
        const item = batchImages[i];
        setBatchProgressLabel(`${i + 1}/${batchImages.length}…`);
        await renderAndDownloadOneImage(item.url, item.name);
      }
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2600);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Batch export failed.');
    } finally {
      setIsExporting(false);
      setBatchProgressLabel(null);
    }
  };

  const showEnhanceCompare = panelTab === 'enhance' && compareMode;

  return (
    <div
      onDragOver={(e) => {
        if (onAddBatchImages && e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setIsDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.target === e.currentTarget) setIsDragOver(false);
      }}
      onDrop={(e) => {
        if (onAddBatchImages && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          setIsDragOver(false);
          onAddBatchImages(Array.from(e.dataTransfer.files));
        }
      }}
      className={`flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden rounded-2xl xl:grid xl:grid-cols-12 xl:gap-6 xl:overflow-visible ${
        isDragOver ? 'ring-2 ring-dashed ring-[#7C3AED]' : ''
      }`}
    >
      {/* Hidden GPU SVG Unsharp Mask Kernel for real-time photo sharpening */}
      <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
        <defs>
          <filter id={sharpenId}>
            <feConvolveMatrix order="3" kernelMatrix={sharpenMatrix} preserveAlpha="true" />
          </filter>
        </defs>
      </svg>

      {/* Locked Photo Preview Slot */}
      <div className="shrink-0 xl:sticky xl:top-20 xl:col-span-7 xl:self-start">
        <div className="neo-card flex h-[38dvh] w-full items-center justify-center overflow-hidden rounded-2xl bg-[#0B0D14] p-1.5 sm:h-[44dvh] lg:h-[48dvh] xl:h-[60vh]">
          {imageUrl ? (
            <div className="relative isolate flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-xl">
              <img
                ref={imgElRef}
                src={imageUrl}
                alt={title}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth && img.naturalHeight) {
                    setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
                  }
                }}
                className="block max-h-[calc(38dvh-12px)] max-w-full rounded-lg object-contain select-none sm:max-h-[calc(44dvh-12px)] lg:max-h-[calc(48dvh-12px)] xl:max-h-[calc(60vh-12px)]"
                style={{ filter: filterCss }}
              />

              {/* Live real-pixel watermark removal canvas (aligned 1:1 with img) */}
              {hasActiveWm && (
                <canvas
                  ref={wmCanvasRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full rounded-lg"
                  style={{ filter: filterCss }}
                />
              )}

              {/* Interactive Circular Brush Painting Overlay */}
              {panelTab === 'watermark' && (
                <WatermarkOverlay
                  strokes={wmStrokes}
                  brushSize={wmBrushSize}
                  showMask={compareWatermark}
                  onChangeStrokes={(next) =>
                    onChangeEdit({ ...edit, watermarkStrokes: next, watermarkRegions: [] })
                  }
                />
              )}

              {/* Before / After Compare slider on Enhance tab */}
              {showEnhanceCompare && (
                <>
                  <img
                    src={imageUrl}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full rounded-lg object-contain select-none"
                    style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                  />
                  <div
                    className="absolute inset-0 z-10 cursor-ew-resize select-none"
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
                      <span className="absolute left-1/2 top-1/2 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[10px] font-bold text-[#0F172A] shadow-md">
                        ↔
                      </span>
                    </div>
                    <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[9.5px] font-semibold text-white">
                      Before
                    </span>
                    <span className="pointer-events-none absolute right-2 top-2 rounded-md bg-[#7C3AED]/85 px-1.5 py-0.5 text-[9.5px] font-semibold text-white">
                      After
                    </span>
                  </div>
                </>
              )}
            </div>
          ) : (
            <p className="text-xs text-white/60">Re-attach photo to edit and export.</p>
          )}
        </div>

        {/* Compact multi-photo strip when adding/dropping multiple images */}
        {(onAddBatchImages || batchImages.length > 1) && (
          <div className="mt-2 flex items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <input
              ref={addPhotosRef}
              type="file"
              multiple
              accept="image/*,.jpg,.jpeg,.png,.webp"
              className="sr-only"
              onChange={(e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                if (files.length > 0 && onAddBatchImages) onAddBatchImages(files);
                e.target.value = '';
              }}
            />
            {batchImages.map((item) => {
              const selected = item.id === activeBatchId;
              return (
                <div key={item.id} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectBatchImage?.(item.id)}
                    title={item.name}
                    className={`block h-11 w-11 overflow-hidden rounded-lg transition cursor-pointer ${
                      selected
                        ? 'ring-2 ring-[#7C3AED]'
                        : 'ring-1 ring-[var(--border-divider)] opacity-80 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={item.thumbnailDataUrl || item.url}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  </button>
                  {batchImages.length > 1 && onRemoveBatchImage && (
                    <button
                      type="button"
                      onClick={() => onRemoveBatchImage(item.id)}
                      aria-label={`Remove ${item.name}`}
                      className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-black/75 text-white hover:bg-red-500 cursor-pointer"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>
              );
            })}
            {onAddBatchImages && (
              <button
                type="button"
                onClick={() => addPhotosRef.current?.click()}
                aria-label="Add more photos"
                title="Add more photos"
                className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg border border-dashed border-[#7C3AED]/60 bg-[#7C3AED]/[0.06] text-[#7C3AED] hover:border-[#7C3AED] hover:bg-[#7C3AED]/[0.14] cursor-pointer dark:text-[#A78BFA]"
              >
                <Plus className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Simple Compact Controls Tray with Pinned Generate Footer */}
      <div className="neo-card flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl xl:col-span-5 xl:flex-none">
        {/* Clean 2-tab switch: Enhance | Watermark */}
        <div className="shrink-0 border-b border-[var(--border-divider)] px-3 py-2 sm:px-4">
          <div className="neo-inset grid grid-cols-2 gap-1 rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => handleSelectTab('enhance')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                panelTab === 'enhance' ? 'snapy-gradient-btn' : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
              }`}
            >
              <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
              Enhance
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('watermark')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                panelTab === 'watermark' ? 'snapy-gradient-btn' : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
              }`}
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              Watermark
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
          {panelTab === 'enhance' ? (
            <EnhancePanel
              edit={edit}
              mediaKind="image"
              imageFormat={exportFormat}
              sourceWidth={naturalSize?.width}
              sourceHeight={naturalSize?.height}
              previewImage={previewImage || imageUrl || undefined}
              compareMode={compareMode}
              onToggleCompare={() => setCompareMode((v) => !v)}
              onChange={onChangeEdit}
            />
          ) : (
            <WatermarkPanel
              edit={edit}
              compareMode={compareWatermark}
              onToggleCompare={() => setCompareWatermark((v) => !v)}
              onChange={onChangeEdit}
              hideActionButton
            />
          )}
        </div>

        <div className="shrink-0 space-y-2 border-t border-[var(--border-divider)] bg-[var(--surface)] px-3 py-2.5 sm:px-4">
          {exportError && (
            <div role="alert" className="flex items-center gap-1.5 rounded-xl border border-red-400/35 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-600 dark:text-red-300">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{exportError}</span>
            </div>
          )}
          <div className="flex items-center gap-2">
            <div className="neo-inset grid w-28 shrink-0 grid-cols-2 gap-0.5 rounded-xl p-0.5">
              <button
                type="button"
                onClick={() => setExportFormat('image/jpeg')}
                className={`rounded-lg py-2 text-[11px] font-semibold cursor-pointer ${
                  exportFormat === 'image/jpeg' ? 'snapy-gradient-btn' : 'text-[var(--fg-muted)]'
                }`}
              >
                JPG
              </button>
              <button
                type="button"
                onClick={() => setExportFormat('image/png')}
                className={`rounded-lg py-2 text-[11px] font-semibold cursor-pointer ${
                  exportFormat === 'image/png' ? 'snapy-gradient-btn' : 'text-[var(--fg-muted)]'
                }`}
              >
                PNG
              </button>
            </div>

            <button
              type="button"
              disabled={!imageUrl || isExporting}
              onClick={() => void handleDownload()}
              className="snapy-gradient-btn flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-45 cursor-pointer"
            >
              {isExporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {batchProgressLabel ? `Exporting ${batchProgressLabel}` : 'Generating…'}
                </>
              ) : justSaved ? (
                <>
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Saved!
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {panelTab === 'watermark'
                      ? `Remove Watermark${estSizeLabel ? ` · ${estSizeLabel}` : ''}`
                      : `Generate${estSizeLabel ? ` · ${estSizeLabel}` : ''}`}
                  </span>
                </>
              )}
            </button>
          </div>
          {batchImages.length > 1 && (
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleExportAllSeparate()}
              className="neo-btn flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl px-3 text-[11px] font-semibold text-[var(--fg)] disabled:opacity-45 cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5 text-[#7C3AED]" aria-hidden="true" />
              Export All Separate ({batchImages.length} photos)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
