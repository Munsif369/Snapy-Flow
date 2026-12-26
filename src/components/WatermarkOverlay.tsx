import { useEffect, useRef, useState } from 'react';
import type { WatermarkStroke } from '../types/captions';
import { createWatermarkStroke, drawWatermarkStrokesToContext } from '../lib/watermarkRemover';

interface WatermarkOverlayProps {
  strokes: WatermarkStroke[];
  brushSize: number; // % of frame short side (2..28)
  showMask: boolean;
  onChangeStrokes: (next: WatermarkStroke[]) => void;
}

/**
 * Interactive Circular Brush Painting Overlay (Wondershare-style).
 * Always shows a crisp, exact-size circular cursor wherever the mouse or finger moves,
 * resizes live as the Circle size slider changes, and marks on single click/tap or drag.
 */
export function WatermarkOverlay({
  strokes,
  brushSize,
  showMask,
  onChangeStrokes,
}: WatermarkOverlayProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<WatermarkStroke | null>(null);
  const hasPointerMovedRef = useRef(false);
  const prevBrushSizeRef = useRef(brushSize);
  const previewTimerRef = useRef<number | null>(null);

  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [cursorNorm, setCursorNorm] = useState<{ nx: number; ny: number } | null>(null);
  const [showCenterPreview, setShowCenterPreview] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);

  // Track exact rendered frame dimensions so circle diameter & mask never drift
  useEffect(() => {
    const box = containerRef.current;
    if (!box) return;
    const sync = () => {
      const rect = box.getBoundingClientRect();
      const w = Math.max(0, Math.round(rect.width));
      const h = Math.max(0, Math.round(rect.height));
      setBoxSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  // Show a brief centered circle preview whenever the user adjusts Circle size before hovering
  useEffect(() => {
    if (prevBrushSizeRef.current === brushSize) return;
    prevBrushSizeRef.current = brushSize;
    if (!hasPointerMovedRef.current && !cursorNorm) {
      setShowCenterPreview(true);
    }
    if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
    previewTimerRef.current = window.setTimeout(() => {
      setShowCenterPreview(false);
    }, 1100);
    return () => {
      if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
    };
  }, [brushSize, cursorNorm]);

  // Redraw crisp translucent violet selection strokes (DPR-aware)
  useEffect(() => {
    const canvas = maskCanvasRef.current;
    if (!canvas || boxSize.w < 2 || boxSize.h < 2) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(boxSize.w * dpr);
    const ph = Math.round(boxSize.h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, boxSize.w, boxSize.h);
    if (!showMask && !isDrawing) return;
    const list = activeStrokeRef.current ? [...strokes, activeStrokeRef.current] : strokes;
    if (list.length === 0) return;
    drawWatermarkStrokesToContext(ctx, 0, 0, boxSize.w, boxSize.h, list, 'rgba(124, 58, 237, 0.5)');
  }, [strokes, showMask, isDrawing, boxSize]);

  const toNormalized = (clientX: number, clientY: number) => {
    const box = containerRef.current;
    if (!box) return null;
    const rect = box.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return null;
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    return { nx, ny, w: rect.width, h: rect.height };
  };

  const paintLiveCanvas = (stroke: WatermarkStroke) => {
    const canvas = maskCanvasRef.current;
    if (!canvas || boxSize.w < 2 || boxSize.h < 2) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, boxSize.w, boxSize.h);
    drawWatermarkStrokesToContext(
      ctx,
      0,
      0,
      boxSize.w,
      boxSize.h,
      [...strokes, stroke],
      'rgba(124, 58, 237, 0.5)',
    );
  };

  const handlePointerEnter = (e: React.PointerEvent) => {
    e.stopPropagation();
    const pos = toNormalized(e.clientX, e.clientY);
    if (!pos) return;
    hasPointerMovedRef.current = true;
    setShowCenterPreview(false);
    setCursorNorm({ nx: pos.nx, ny: pos.ny });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    // Only handle primary button for mouse; touch/pen always allowed
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const pos = toNormalized(e.clientX, e.clientY);
    if (!pos) return;
    hasPointerMovedRef.current = true;
    setShowCenterPreview(false);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
    const nextStroke = createWatermarkStroke(brushSize, pos.nx, pos.ny);
    activeStrokeRef.current = nextStroke;
    setIsDrawing(true);
    setCursorNorm({ nx: pos.nx, ny: pos.ny });
    paintLiveCanvas(nextStroke);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    e.stopPropagation();
    const pos = toNormalized(e.clientX, e.clientY);
    if (!pos) return;
    hasPointerMovedRef.current = true;
    setShowCenterPreview(false);
    setCursorNorm({ nx: pos.nx, ny: pos.ny });

    const cur = activeStrokeRef.current;
    if (!cur) return;
    e.preventDefault();
    const last = cur.points[cur.points.length - 1];
    const dist = Math.hypot(pos.nx - last.x, pos.ny - last.y);
    if (dist < 0.003) return;
    cur.points.push({ x: pos.nx, y: pos.ny });
    paintLiveCanvas(cur);
  };

  const finishStroke = (e: React.PointerEvent) => {
    e.stopPropagation();
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    setIsDrawing(false);
    if (e.pointerType === 'touch') {
      // Keep last touch circle briefly hidden after lift so repaired pixels read cleanly
      setCursorNorm(null);
    }
    if (finished && finished.points.length > 0) {
      onChangeStrokes([...strokes, finished]);
    }
  };

  // Exact same diameter formula as drawWatermarkStrokesToContext in watermarkRemover.ts
  const shortSide = Math.min(boxSize.w, boxSize.h);
  const liveDiam = shortSide > 0 ? Math.max(6, (brushSize / 100) * shortSide) : 0;
  const displayPos = cursorNorm
    ? { x: cursorNorm.nx * boxSize.w, y: cursorNorm.ny * boxSize.h }
    : showCenterPreview && boxSize.w > 0 && boxSize.h > 0
      ? { x: boxSize.w / 2, y: boxSize.h / 2 }
      : null;

  return (
    <div
      ref={containerRef}
      role="application"
      aria-label="Paint over watermark with circular brush"
      className="absolute inset-0 z-10 touch-none cursor-none select-none"
      onPointerEnter={handlePointerEnter}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishStroke}
      onPointerCancel={finishStroke}
      onPointerLeave={(e) => {
        if (!activeStrokeRef.current && e.pointerType !== 'touch') {
          setCursorNorm(null);
        }
      }}
      onClick={(e) => {
        // Never allow clicks on the watermark canvas to leak through to video play/pause or backdrop
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <canvas ref={maskCanvasRef} className="pointer-events-none h-full w-full" />

      {/* Exact-size circular brush cursor ring with precision center dot */}
      {displayPos && liveDiam > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[#7C3AED]/18 shadow-[0_0_0_1.5px_rgba(124,58,237,0.95),0_2px_10px_rgba(0,0,0,0.35)]"
          style={{
            left: displayPos.x,
            top: displayPos.y,
            width: liveDiam,
            height: liveDiam,
          }}
        >
          <span className="h-1 w-1 rounded-full bg-white shadow-[0_0_0_1px_rgba(124,58,237,0.95)]" />
        </div>
      )}
    </div>
  );
}
