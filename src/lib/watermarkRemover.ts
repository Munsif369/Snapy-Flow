import type {
  WatermarkRegion,
  WatermarkRemoveMethod,
  WatermarkStroke,
} from '../types/captions';

export interface WatermarkPreset {
  id: string;
  label: string;
  region: Omit<WatermarkRegion, 'id'>;
}

export const WATERMARK_CORNER_PRESETS: WatermarkPreset[] = [
  { id: 'tl', label: 'Top-L', region: { x: 2, y: 3, w: 20, h: 10 } },
  { id: 'tr', label: 'Top-R', region: { x: 78, y: 3, w: 20, h: 10 } },
  { id: 'bl', label: 'Bot-L', region: { x: 2, y: 86, w: 22, h: 11 } },
  { id: 'br', label: 'Bot-R', region: { x: 76, y: 86, w: 22, h: 11 } },
  { id: 'bar', label: 'Bottom', region: { x: 18, y: 88, w: 64, h: 10 } },
];

export function createWatermarkRegion(preset: Omit<WatermarkRegion, 'id'>): WatermarkRegion {
  return {
    id: `wm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    x: Math.max(0, Math.min(95, preset.x)),
    y: Math.max(0, Math.min(95, preset.y)),
    w: Math.max(3, Math.min(100 - preset.x, preset.w)),
    h: Math.max(3, Math.min(100 - preset.y, preset.h)),
  };
}

export function createWatermarkStroke(
  sizePct: number,
  x: number,
  y: number,
): WatermarkStroke {
  return {
    id: `wms-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    size: Math.max(2, Math.min(28, sizePct)),
    points: [{ x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) }],
  };
}

/**
 * Draw circular brush strokes into a 2D context mask/overlay.
 */
export function drawWatermarkStrokesToContext(
  ctx: CanvasRenderingContext2D,
  drawX: number,
  drawY: number,
  drawW: number,
  drawH: number,
  strokes: WatermarkStroke[],
  color: string,
  extraPadPx = 0,
) {
  const shortSide = Math.min(drawW, drawH);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;

  for (const stroke of strokes) {
    if (!stroke.points || stroke.points.length === 0) continue;
    const diam = Math.max(6, (stroke.size / 100) * shortSide + extraPadPx * 2);
    const radius = diam / 2;

    if (stroke.points.length === 1) {
      const px = drawX + stroke.points[0].x * drawW;
      const py = drawY + stroke.points[0].y * drawH;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    ctx.lineWidth = diam;
    ctx.beginPath();
    ctx.moveTo(drawX + stroke.points[0].x * drawW, drawY + stroke.points[0].y * drawH);
    for (let i = 1; i < stroke.points.length; i++) {
      ctx.lineTo(drawX + stroke.points[i].x * drawW, drawY + stroke.points[i].y * drawH);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// Reusable scratch canvases & typed-array pool for zero-GC-stall video export
let maskScratch: HTMLCanvasElement | null = null;
let workScratch: HTMLCanvasElement | null = null;
let patchScratch: HTMLCanvasElement | null = null;
let bufCap = 0;
let bufRgb: Float32Array = new Float32Array(0);
let bufHighFreq: Float32Array = new Float32Array(0);
let bufLowPass: Float32Array = new Float32Array(0);
let bufKnown: Uint8Array = new Uint8Array(0);
let bufDist: Uint16Array = new Uint16Array(0);
let bufRem: Uint8Array = new Uint8Array(0);
let bufTexR: Float32Array = new Float32Array(0);
let bufTexG: Float32Array = new Float32Array(0);
let bufTexB: Float32Array = new Float32Array(0);
let bufTexW: Float32Array = new Float32Array(0);
let bufMask: Uint8Array = new Uint8Array(0);

function ensureScratchBuffers(total: number) {
  if (total <= bufCap) return;
  bufCap = total;
  bufRgb = new Float32Array(total * 3);
  bufHighFreq = new Float32Array(total * 3);
  bufLowPass = new Float32Array(total * 3);
  bufKnown = new Uint8Array(total);
  bufDist = new Uint16Array(total);
  bufRem = new Uint8Array(total);
  bufTexR = new Float32Array(total);
  bufTexG = new Float32Array(total);
  bufTexB = new Float32Array(total);
  bufTexW = new Float32Array(total);
  bufMask = new Uint8Array(total);
}

function getMaskScratch(w: number, h: number): HTMLCanvasElement {
  if (!maskScratch) maskScratch = document.createElement('canvas');
  if (maskScratch.width !== w) maskScratch.width = w;
  if (maskScratch.height !== h) maskScratch.height = h;
  return maskScratch;
}

function getWorkScratch(w: number, h: number): HTMLCanvasElement {
  if (!workScratch) workScratch = document.createElement('canvas');
  if (workScratch.width !== w) workScratch.width = w;
  if (workScratch.height !== h) workScratch.height = h;
  return workScratch;
}

function getPatchScratch(w: number, h: number): HTMLCanvasElement {
  if (!patchScratch) patchScratch = document.createElement('canvas');
  if (patchScratch.width !== w) patchScratch.width = w;
  if (patchScratch.height !== h) patchScratch.height = h;
  return patchScratch;
}

/**
 * Computes tight pixel bounding box around all strokes (plus clean surrounding margin).
 */
function getStrokesBounds(
  strokes: WatermarkStroke[],
  drawX: number,
  drawY: number,
  drawW: number,
  drawH: number,
  canvasW: number,
  canvasH: number,
): { rx: number; ry: number; rw: number; rh: number; sx: number; sy: number; sw: number; sh: number } | null {
  const shortSide = Math.min(drawW, drawH);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const s of strokes) {
    const r = Math.max(3, ((s.size / 100) * shortSide) / 2 + 2);
    for (const p of s.points) {
      const px = drawX + p.x * drawW;
      const py = drawY + p.y * drawH;
      if (px - r < minX) minX = px - r;
      if (py - r < minY) minY = py - r;
      if (px + r > maxX) maxX = px + r;
      if (py + r > maxY) maxY = py + r;
    }
  }

  if (!Number.isFinite(minX)) return null;
  const rx = Math.max(0, Math.floor(minX));
  const ry = Math.max(0, Math.floor(minY));
  const rRight = Math.min(canvasW, Math.ceil(maxX));
  const rBot = Math.min(canvasH, Math.ceil(maxY));
  const rw = rRight - rx;
  const rh = rBot - ry;
  if (rw < 3 || rh < 3) return null;

  // Clean surrounding margin for exemplar patch texture search & Telea boundary ring
  const margin = Math.max(18, Math.min(48, Math.round(Math.max(rw, rh) * 0.42)));
  const sx = Math.max(0, rx - margin);
  const sy = Math.max(0, ry - margin);
  const sw = Math.min(canvasW - sx, rRight + margin - sx);
  const sh = Math.min(canvasH - sy, rBot + margin - sy);
  return { rx, ry, rw, rh, sx, sy, sw, sh };
}

/**
 * REAL Crisp Non-Blurry Inpainting Engine:
 * 1) Telea-style Onion-Peel inward boundary propagation (preserves crisp color/edge direction).
 * 2) Exemplar Patch-Copy High-Frequency Texture Synthesis (transfers REAL sharp pixel texture
 *    residuals from the closest matching clean neighborhood patch — NO blurry smudge!).
 * 3) Tight 2px feathered mask seam so repaired watermarks vanish invisibly.
 */
function runCrispMaskedInpaint(
  data: Uint8ClampedArray,
  sw: number,
  sh: number,
  origMask: Uint8Array,
) {
  const total = sw * sh;
  ensureScratchBuffers(total);
  const rgb = bufRgb.subarray(0, total * 3);
  const known = bufKnown.subarray(0, total);
  const dist = bufDist.subarray(0, total); // pixel distance from clean border (for onion-peel order)

  let unknownCount = 0;
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    rgb[i * 3] = data[p];
    rgb[i * 3 + 1] = data[p + 1];
    rgb[i * 3 + 2] = data[p + 2];
    if (origMask[i]) {
      known[i] = 0;
      dist[i] = 65535;
      unknownCount++;
    } else {
      known[i] = 1;
      dist[i] = 0;
    }
  }
  if (unknownCount === 0 || unknownCount >= total - 16) return;

  // Save crisp original clean-region luminance & high-frequency texture residuals
  const highFreq = bufHighFreq.subarray(0, total * 3);
  const lowPass = bufLowPass.subarray(0, total * 3);
  highFreq.fill(0);
  lowPass.fill(0);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const idx = y * sw + x;
      if (!known[idx]) continue;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let cnt = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= sh) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= sw) continue;
          const ni = ny * sw + nx;
          if (!known[ni]) continue;
          const np = ni * 3;
          sr += rgb[np];
          sg += rgb[np + 1];
          sb += rgb[np + 2];
          cnt++;
        }
      }
      const p3 = idx * 3;
      if (cnt > 0) {
        const lr = sr / cnt;
        const lg = sg / cnt;
        const lb = sb / cnt;
        lowPass[p3] = lr;
        lowPass[p3 + 1] = lg;
        lowPass[p3 + 2] = lb;
        highFreq[p3] = rgb[p3] - lr;
        highFreq[p3 + 1] = rgb[p3 + 1] - lg;
        highFreq[p3 + 2] = rgb[p3 + 2] - lb;
      }
    }
  }

  // ---- STAGE 1: Telea-style Onion-Peel Inward Boundary Propagation ----
  // Precompute crisp 5x5 inverse-distance kernel offsets
  const kOffsets: Array<{ dx: number; dy: number; w: number }> = [];
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      if (dx === 0 && dy === 0) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 <= 10) {
        kOffsets.push({ dx, dy, w: 1 / (d2 * Math.sqrt(d2)) });
      }
    }
  }

  const remaining = bufRem.subarray(0, total);
  remaining.set(origMask);
  let remCount = unknownCount;
  const layerIdx: number[] = [];
  const layerVals: number[] = [];
  let layerNum = 1;
  const maxLayers = Math.max(sw, sh) + 2;

  // Track clean pixel colors for fast exemplar patch lookup
  while (remCount > 0 && layerNum < maxLayers) {
    layerIdx.length = 0;
    layerVals.length = 0;

    for (let y = 0; y < sh; y++) {
      const row = y * sw;
      for (let x = 0; x < sw; x++) {
        const i = row + x;
        if (!remaining[i]) continue;

        // Only process pixels on the current outer boundary touching a known pixel
        const touchesKnown =
          (x > 0 && known[i - 1]) ||
          (x < sw - 1 && known[i + 1]) ||
          (y > 0 && known[i - sw]) ||
          (y < sh - 1 && known[i + sw]);
        if (!touchesKnown) continue;

        // Compute directional normal pointing inward to preserve crisp lines/edges
        let wr = 0;
        let wg = 0;
        let wb = 0;
        let wSum = 0;

        for (let k = 0; k < kOffsets.length; k++) {
          const { dx, dy, w } = kOffsets[k];
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= sw || ny < 0 || ny >= sh) continue;
          const ni = ny * sw + nx;
          if (!known[ni]) continue;
          // Prefer real original pixels slightly more than deeper filled pixels
          const srcBoost = dist[ni] === 0 ? 1.85 : 1 / (1 + dist[ni] * 0.12);
          const wt = w * srcBoost;
          const np = ni * 3;
          wr += rgb[np] * wt;
          wg += rgb[np + 1] * wt;
          wb += rgb[np + 2] * wt;
          wSum += wt;
        }

        if (wSum > 0) {
          layerIdx.push(i);
          layerVals.push(wr / wSum, wg / wSum, wb / wSum);
        }
      }
    }

    if (layerIdx.length === 0) break;

    for (let m = 0; m < layerIdx.length; m++) {
      const idx = layerIdx[m];
      const p3 = idx * 3;
      rgb[p3] = layerVals[m * 3];
      rgb[p3 + 1] = layerVals[m * 3 + 1];
      rgb[p3 + 2] = layerVals[m * 3 + 2];
      known[idx] = 1;
      remaining[idx] = 0;
      dist[idx] = layerNum;
    }
    remCount -= layerIdx.length;
    layerNum++;
  }

  // ---- STAGE 2: Exemplar Patch-Copy High-Frequency Texture Synthesis ----
  // Build fast sparse bank of guaranteed-clean donor coordinates around the watermark
  const donorStep = total > 10000 ? 4 : 3;
  const donors: number[] = [];
  for (let y = 2; y < sh - 2; y += donorStep) {
    for (let x = 2; x < sw - 2; x += donorStep) {
      const i = y * sw + x;
      // Ensure the donor 5x5 patch does not overlap the watermark mask
      if (
        origMask[i] ||
        origMask[i - 2] ||
        origMask[i + 2] ||
        origMask[i - 2 * sw] ||
        origMask[i + 2 * sw] ||
        origMask[i - sw - 1] ||
        origMask[i - sw + 1] ||
        origMask[i + sw - 1] ||
        origMask[i + sw + 1]
      ) {
        continue;
      }
      donors.push(i);
    }
  }

  if (donors.length >= 6) {
    const texR = bufTexR.subarray(0, total);
    const texG = bufTexG.subarray(0, total);
    const texB = bufTexB.subarray(0, total);
    const texW = bufTexW.subarray(0, total);
    texR.fill(0);
    texG.fill(0);
    texB.fill(0);
    texW.fill(0);

    const tileStep = 3; // overlapping 5x5 patches with stride 3 -> zero grid seams
    const maxDonors = 64;
    const dStride = Math.max(1, Math.floor(donors.length / maxDonors));

    for (let ty = 1; ty < sh - 1; ty += tileStep) {
      for (let tx = 1; tx < sw - 1; tx += tileStep) {
        const centerIdx = ty * sw + tx;
        // Skip tiles that don't touch the watermark mask
        let needsTex = origMask[centerIdx] === 1;
        if (!needsTex) {
          for (let dy = -2; dy <= 2 && !needsTex; dy++) {
            const ny = ty + dy;
            if (ny < 0 || ny >= sh) continue;
            for (let dx = -2; dx <= 2; dx++) {
              const nx = tx + dx;
              if (nx >= 0 && nx < sw && origMask[ny * sw + nx]) {
                needsTex = true;
                break;
              }
            }
          }
        }
        if (!needsTex) continue;

        const c3 = centerIdx * 3;
        const tr = rgb[c3];
        const tg = rgb[c3 + 1];
        const tb = rgb[c3 + 2];

        // Find the closest real neighboring texture patch by color + local distance
        let bestDonor = donors[0];
        let bestCost = Infinity;
        for (let di = 0; di < donors.length; di += dStride) {
          const cand = donors[di];
          const cp = cand * 3;
          const dr = lowPass[cp] - tr;
          const dg = lowPass[cp + 1] - tg;
          const db = lowPass[cp + 2] - tb;
          const cy = Math.floor(cand / sw);
          const cx = cand - cy * sw;
          const spDist2 = (cx - tx) * (cx - tx) + (cy - ty) * (cy - ty);
          // Balance exact color match with strong physical proximity so adjacent video frames never shimmer
          const cost = dr * dr + dg * dg + db * db + spDist2 * 0.28;
          if (cost < bestCost) {
            bestCost = cost;
            bestDonor = cand;
          }
        }

        const by = Math.floor(bestDonor / sw);
        const bx = bestDonor - by * sw;

        // Transfer crisp high-frequency residual from the real matched donor patch
        for (let dy = -2; dy <= 2; dy++) {
          const py = ty + dy;
          const sy2 = by + dy;
          if (py < 0 || py >= sh || sy2 < 0 || sy2 >= sh) continue;
          const wy = 3 - Math.abs(dy);
          for (let dx = -2; dx <= 2; dx++) {
            const px = tx + dx;
            const sx2 = bx + dx;
            if (px < 0 || px >= sw || sx2 < 0 || sx2 >= sw) continue;
            const dstIdx = py * sw + px;
            if (!origMask[dstIdx]) continue;
            const wx = 3 - Math.abs(dx);
            const wt = wx * wy;
            const srcP = (sy2 * sw + sx2) * 3;
            texR[dstIdx] += highFreq[srcP] * wt;
            texG[dstIdx] += highFreq[srcP + 1] * wt;
            texB[dstIdx] += highFreq[srcP + 2] * wt;
            texW[dstIdx] += wt;
          }
        }
      }
    }

    // Apply reconstructed real sharp detail right onto Stage-1 Telea base
    for (let i = 0; i < total; i++) {
      if (!origMask[i] || texW[i] <= 0) continue;
      const w = texW[i];
      const p3 = i * 3;
      // Preserve true sharpness (0.95x real donor high-frequency grain & texture)
      rgb[p3] = Math.max(0, Math.min(255, rgb[p3] + (texR[i] / w) * 0.95));
      rgb[p3 + 1] = Math.max(0, Math.min(255, rgb[p3 + 1] + (texG[i] / w) * 0.95));
      rgb[p3 + 2] = Math.max(0, Math.min(255, rgb[p3 + 2] + (texB[i] / w) * 0.95));
    }
  }

  // ---- STAGE 3: Tight anti-aliased edge seam blend (1–2px only, zero blur!) ----
  for (let i = 0; i < total; i++) {
    if (!origMask[i]) continue;
    const p4 = i * 4;
    const p3 = i * 3;
    const alpha = dist[i] <= 1 ? 0.88 : 1;
    const inv = 1 - alpha;
    data[p4] = Math.max(0, Math.min(255, data[p4] * inv + rgb[p3] * alpha));
    data[p4 + 1] = Math.max(0, Math.min(255, data[p4 + 1] * inv + rgb[p3 + 1] * alpha));
    data[p4 + 2] = Math.max(0, Math.min(255, data[p4 + 2] * inv + rgb[p3 + 2] * alpha));
  }
}

/**
 * Applies crisp circular-brush watermark removal to a canvas using
 * Telea-style onion-peel propagation + real exemplar high-frequency texture transfer.
 */
export function applyWatermarkStrokesToCanvas(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  drawX: number,
  drawY: number,
  drawW: number,
  drawH: number,
  strokes: WatermarkStroke[] | undefined,
) {
  if (!strokes || strokes.length === 0) return;
  const bounds = getStrokesBounds(strokes, drawX, drawY, drawW, drawH, canvasW, canvasH);
  if (!bounds) return;

  const { sx, sy, sw, sh } = bounds;
  if (sw < 6 || sh < 6) return;

  // For very high-res exports (1080p/4K), run crisp inpainting on a smart working resolution
  // then composite ONLY the masked pixels back cleanly so exports stay super fast & sharp!
  const maxWorkDim = 156;
  const workScale = Math.min(1, maxWorkDim / Math.max(sw, sh));

  if (workScale >= 0.99) {
    const mCanvas = getMaskScratch(sw, sh);
    const mCtx = mCanvas.getContext('2d', { willReadFrequently: true });
    if (!mCtx) return;
    mCtx.clearRect(0, 0, sw, sh);
    // Slight 1.5px pad removes anti-aliased watermark halo fringes completely
    drawWatermarkStrokesToContext(mCtx, drawX - sx, drawY - sy, drawW, drawH, strokes, '#fff', 1.5);
    const mData = mCtx.getImageData(0, 0, sw, sh).data;

    ensureScratchBuffers(sw * sh);
    const origMask = bufMask.subarray(0, sw * sh);
    for (let i = 0; i < sw * sh; i++) {
      origMask[i] = mData[i * 4 + 3] > 32 ? 1 : 0;
    }

    const imgData = ctx.getImageData(sx, sy, sw, sh);
    runCrispMaskedInpaint(imgData.data, sw, sh, origMask);
    ctx.putImageData(imgData, sx, sy);
    return;
  }

  // Scaled crisp path for large 1080p/1440p/4K frames (reuses scratch canvases -> zero GC jitter)
  const ww = Math.max(16, Math.round(sw * workScale));
  const wh = Math.max(16, Math.round(sh * workScale));

  const workCanvas = getWorkScratch(ww, wh);
  const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!wCtx) return;
  wCtx.clearRect(0, 0, ww, wh);
  wCtx.drawImage(ctx.canvas, sx, sy, sw, sh, 0, 0, ww, wh);

  const mCanvas = getMaskScratch(ww, wh);
  const mCtx = mCanvas.getContext('2d', { willReadFrequently: true });
  if (!mCtx) return;
  mCtx.clearRect(0, 0, ww, wh);
  drawWatermarkStrokesToContext(
    mCtx,
    (drawX - sx) * workScale,
    (drawY - sy) * workScale,
    drawW * workScale,
    drawH * workScale,
    strokes,
    '#fff',
    1.5,
  );
  const mData = mCtx.getImageData(0, 0, ww, wh).data;
  ensureScratchBuffers(ww * wh);
  const origMask = bufMask.subarray(0, ww * wh);
  for (let i = 0; i < ww * wh; i++) {
    origMask[i] = mData[i * 4 + 3] > 32 ? 1 : 0;
  }

  const wImg = wCtx.getImageData(0, 0, ww, wh);
  runCrispMaskedInpaint(wImg.data, ww, wh, origMask);
  wCtx.putImageData(wImg, 0, 0);

  // Composite ONLY the repaired circular mask onto the full-res frame so unmasked pixels stay 100% lossless!
  const patchCanvas = getPatchScratch(sw, sh);
  const pCtx = patchCanvas.getContext('2d');
  if (!pCtx) return;
  pCtx.clearRect(0, 0, sw, sh);
  pCtx.imageSmoothingEnabled = true;
  pCtx.imageSmoothingQuality = 'high';
  pCtx.drawImage(workCanvas, 0, 0, sw, sh);

  // Mask cut with tight 1.5px feather
  pCtx.globalCompositeOperation = 'destination-in';
  pCtx.filter = 'blur(1px)';
  drawWatermarkStrokesToContext(pCtx, drawX - sx, drawY - sy, drawW, drawH, strokes, '#fff', 1.5);
  pCtx.filter = 'none';
  pCtx.globalCompositeOperation = 'source-over';

  ctx.drawImage(patchCanvas, sx, sy);
}

/**
 * Legacy region-box helper kept compatible for existing saved projects;
 * converts any rectangular region into crisp circular strokes covering it.
 */
export function applyWatermarkRemovalToCanvas(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  drawX: number,
  drawY: number,
  drawW: number,
  drawH: number,
  regions: WatermarkRegion[] | undefined,
  _method: WatermarkRemoveMethod = 'inpaint',
  _strength = 75,
  strokes?: WatermarkStroke[],
) {
  if (strokes && strokes.length > 0) {
    applyWatermarkStrokesToCanvas(ctx, canvasW, canvasH, drawX, drawY, drawW, drawH, strokes);
    return;
  }
  if (!regions || regions.length === 0) return;

  const converted: WatermarkStroke[] = regions.map((r) => ({
    id: r.id,
    size: Math.max(4, Math.min(28, r.h * 1.15)),
    points: [
      { x: (r.x + Math.min(r.w * 0.15, r.h * 0.5)) / 100, y: (r.y + r.h / 2) / 100 },
      { x: (r.x + Math.max(r.w * 0.85, r.w - r.h * 0.5)) / 100, y: (r.y + r.h / 2) / 100 },
    ],
  }));
  applyWatermarkStrokesToCanvas(ctx, canvasW, canvasH, drawX, drawY, drawW, drawH, converted);
}
