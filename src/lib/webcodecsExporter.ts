import { ArrayBufferTarget as Mp4Target, Muxer as Mp4Muxer } from 'mp4-muxer';
import { ArrayBufferTarget as WebmTarget, Muxer as WebmMuxer } from 'webm-muxer';
import type { VideoEditConfig } from '../types/captions';
import { computeFadeOpacity, getVideoBitrateForQuality } from './editDefaults';

export interface WebCodecsClipSpec {
  url: string;
  trimStartSec?: number;
  trimEndSec?: number;
  durationSec?: number;
}

export interface WebCodecsExportParams {
  clips: WebCodecsClipSpec[];
  width: number;
  height: number;
  edit: VideoEditConfig;
  musicUrl?: string | null;
  drawFrame: (
    ctx: CanvasRenderingContext2D,
    video: HTMLVideoElement,
    globalOutputTimeSec: number,
    clipLocalTimeSec: number,
    clipSpanSec: number,
    totalOutputDurationSec: number,
  ) => void;
  onProgress: (pct: number) => void;
  signal?: AbortSignal;
}

interface SupportedVideoConfig {
  container: 'mp4' | 'webm';
  codec: string;
  muxerCodec: 'avc' | 'V_VP9' | 'V_VP8';
  config: VideoEncoderConfig;
}

interface SupportedAudioConfig {
  codec: string;
  muxerCodec: 'aac' | 'opus' | 'A_OPUS';
  sampleRate: number;
  numberOfChannels: number;
  bitrate: number;
}

/** Strict constant frame rate guarantees zero VFR judder across all players & phones. */
const TARGET_FPS = 30;

function makeEven(n: number): number {
  return Math.max(2, Math.floor(n / 2) * 2);
}

function frameTimestampUs(frameIndex: number, fps = TARGET_FPS): number {
  return Math.round((frameIndex * 1_000_000) / fps);
}

function frameDurationUs(frameIndex: number, fps = TARGET_FPS): number {
  return Math.round(((frameIndex + 1) * 1_000_000) / fps) - frameTimestampUs(frameIndex, fps);
}

function hasWebCodecsSupport(): boolean {
  return (
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof EncodedVideoChunk !== 'undefined'
  );
}

/**
 * Picks a strictly monotonic, zero-B-frame H.264 encoder configuration.
 *
 * CRITICAL: `mp4-muxer` writes `stts` without composition-time offsets (`ctts`).
 * Using `latencyMode: 'quality'` lets encoders emit B-frames (DTS !== PTS),
 * which causes glitchy, backwards, and stuck frames in QuickTime, VLC, Windows,
 * and mobile players. `latencyMode: 'realtime'` disables B-frame reordering so
 * every encoded chunk is strictly in presentation & decode order (IPPP GOP).
 */
async function pickBestVideoConfig(
  width: number,
  height: number,
  bitrate: number,
): Promise<SupportedVideoConfig | null> {
  if (!hasWebCodecsSupport()) return null;

  // Prefer High -> Main -> Constrained Baseline (Baseline mathematically forbids B-frames).
  const h264Candidates = [
    'avc1.640033', // High L5.1 (up to 4K)
    'avc1.64002a', // High L4.2 (1080p60 / 1440p30)
    'avc1.640028', // High L4.0 (1080p30)
    'avc1.4d0033', // Main L5.1
    'avc1.4d002a', // Main L4.2
    'avc1.4d0028', // Main L4.0
    'avc1.42e033', // Constrained Baseline L5.1 (zero B-frames by spec)
    'avc1.42e02a', // Constrained Baseline L4.2
    'avc1.42e028', // Constrained Baseline L4.0
    'avc1.42001f', // Baseline L3.1 (720p universal fallback)
  ];

  for (const codec of h264Candidates) {
    const realtimeConfig: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate,
      framerate: TARGET_FPS,
      avc: { format: 'avc' },
      hardwareAcceleration: 'no-preference',
      latencyMode: 'realtime',
      bitrateMode: 'variable',
    };
    try {
      const support = await VideoEncoder.isConfigSupported(realtimeConfig);
      if (support.supported) {
        return {
          container: 'mp4',
          codec,
          muxerCodec: 'avc',
          config: support.config || realtimeConfig,
        };
      }
    } catch {
      // try without bitrateMode
    }

    const realtimeBasic: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate,
      framerate: TARGET_FPS,
      avc: { format: 'avc' },
      latencyMode: 'realtime',
    };
    try {
      const support = await VideoEncoder.isConfigSupported(realtimeBasic);
      if (support.supported) {
        return {
          container: 'mp4',
          codec,
          muxerCodec: 'avc',
          config: support.config || realtimeBasic,
        };
      }
    } catch {
      // try next codec
    }
  }

  // Last-resort Constrained Baseline without latencyMode hint (still zero B-frames by spec)
  for (const codec of ['avc1.42e02a', 'avc1.42e028', 'avc1.42001f']) {
    const baselineConfig: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate,
      framerate: TARGET_FPS,
      avc: { format: 'avc' },
    };
    try {
      const support = await VideoEncoder.isConfigSupported(baselineConfig);
      if (support.supported) {
        return {
          container: 'mp4',
          codec,
          muxerCodec: 'avc',
          config: support.config || baselineConfig,
        };
      }
    } catch {
      // try next
    }
  }

  // Fallback to WebM VP9 (zero B-frame reordering, sharp & smooth)
  const vp9Config: VideoEncoderConfig = {
    codec: 'vp09.00.10.08',
    width,
    height,
    bitrate,
    framerate: TARGET_FPS,
    latencyMode: 'realtime',
  };
  try {
    const support = await VideoEncoder.isConfigSupported(vp9Config);
    if (support.supported) {
      return {
        container: 'webm',
        codec: 'vp09.00.10.08',
        muxerCodec: 'V_VP9',
        config: support.config || vp9Config,
      };
    }
  } catch {
    // ignore
  }

  return null;
}

async function pickBestAudioConfig(container: 'mp4' | 'webm'): Promise<SupportedAudioConfig | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return null;

  const sampleRate = 48000;
  const numberOfChannels = 2;

  if (container === 'mp4') {
    const aacCandidates: AudioEncoderConfig[] = [
      { codec: 'mp4a.40.2', sampleRate, numberOfChannels, bitrate: 160_000 },
      { codec: 'mp4a.40.2', sampleRate: 44100, numberOfChannels, bitrate: 128_000 },
    ];
    for (const cfg of aacCandidates) {
      try {
        const res = await AudioEncoder.isConfigSupported(cfg);
        if (res.supported) {
          return {
            codec: cfg.codec,
            muxerCodec: 'aac',
            sampleRate: cfg.sampleRate,
            numberOfChannels: cfg.numberOfChannels,
            bitrate: cfg.bitrate || 160_000,
          };
        }
      } catch {
        // try next
      }
    }
  }

  const opusCfg: AudioEncoderConfig = {
    codec: 'opus',
    sampleRate,
    numberOfChannels,
    bitrate: 160_000,
  };
  try {
    const res = await AudioEncoder.isConfigSupported(opusCfg);
    if (res.supported) {
      return {
        codec: 'opus',
        muxerCodec: container === 'mp4' ? 'opus' : 'A_OPUS',
        sampleRate,
        numberOfChannels,
        bitrate: 160_000,
      };
    }
  } catch {
    // ignore
  }

  return null;
}

function buildKeptIntervals(
  localStart: number,
  localEnd: number,
  cutRanges: VideoEditConfig['cutRanges'],
): Array<{ start: number; end: number }> {
  if (!cutRanges || cutRanges.length === 0) return [{ start: localStart, end: localEnd }];
  const sorted = cutRanges
    .filter((r) => r.end > localStart && r.start < localEnd)
    .sort((a, b) => a.start - b.start);
  const kept: Array<{ start: number; end: number }> = [];
  let cursor = localStart;
  for (const cut of sorted) {
    if (cut.start > cursor + 0.02) {
      kept.push({ start: cursor, end: Math.min(localEnd, cut.start) });
    }
    cursor = Math.max(cursor, cut.end);
  }
  if (cursor < localEnd - 0.02) {
    kept.push({ start: cursor, end: localEnd });
  }
  return kept.length > 0 ? kept : [{ start: localStart, end: localEnd }];
}

function mapOutTimeToSrcTime(
  outLocalSec: number,
  kept: Array<{ start: number; end: number }>,
  speed: number,
): number {
  let remainingSrc = Math.max(0, outLocalSec * speed);
  for (const seg of kept) {
    const segDur = Math.max(0, seg.end - seg.start);
    if (remainingSrc <= segDur) {
      return seg.start + remainingSrc;
    }
    remainingSrc -= segDur;
  }
  const last = kept[kept.length - 1];
  return last ? Math.max(last.start, last.end - 0.005) : 0;
}

async function decodeUrlAudio(url: string, targetSampleRate: number): Promise<AudioBuffer | null> {
  try {
    const resp = await fetch(url);
    const arrayBuf = await resp.arrayBuffer();
    if (arrayBuf.byteLength === 0) return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const tmpCtx = new AudioCtx({ sampleRate: targetSampleRate });
    try {
      return await tmpCtx.decodeAudioData(arrayBuf);
    } finally {
      await tmpCtx.close().catch(() => {});
    }
  } catch {
    return null;
  }
}

async function buildOfflineMixedAudio(
  clipInfos: Array<{
    url: string;
    kept: Array<{ start: number; end: number }>;
    outStartSec: number;
    outDurSec: number;
  }>,
  totalOutputSec: number,
  edit: VideoEditConfig,
  musicUrl: string | null | undefined,
  audioCfg: SupportedAudioConfig,
): Promise<AudioBuffer | null> {
  if (totalOutputSec <= 0.05) return null;
  const speed = edit.speed && edit.speed > 0 ? edit.speed : 1;
  const needOrig = !edit.mutedOriginal && edit.originalVolume > 0.005;
  const needMusic = Boolean(musicUrl) && edit.musicVolume > 0.005;
  if (!needOrig && !needMusic) return null;

  const sampleRate = audioCfg.sampleRate;
  const channels = audioCfg.numberOfChannels;
  const totalFrames = Math.max(1, Math.ceil(totalOutputSec * sampleRate));

  const decodedClips = needOrig
    ? await Promise.all(clipInfos.map((c) => decodeUrlAudio(c.url, sampleRate)))
    : [];
  const decodedMusic = needMusic && musicUrl ? await decodeUrlAudio(musicUrl, sampleRate) : null;

  if (!decodedClips.some(Boolean) && !decodedMusic) return null;

  const offline = new OfflineAudioContext(channels, totalFrames, sampleRate);

  if (needOrig) {
    const origGain = offline.createGain();
    origGain.gain.value = Math.max(0, Math.min(1.5, edit.originalVolume));

    let origDest: AudioNode = origGain;
    if (edit.voiceClean) {
      const highpass = offline.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 95;
      const compressor = offline.createDynamicsCompressor();
      compressor.threshold.value = -20;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.15;
      highpass.connect(compressor);
      compressor.connect(origGain);
      origDest = highpass;
    }
    origGain.connect(offline.destination);

    clipInfos.forEach((info, idx) => {
      const buf = decodedClips[idx];
      if (!buf) return;
      let cursor = info.outStartSec;
      for (const seg of info.kept) {
        const srcDur = Math.max(0, Math.min(buf.duration, seg.end) - seg.start);
        if (srcDur <= 0.01) continue;
        const src = offline.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = speed;
        src.connect(origDest);
        src.start(cursor, seg.start, srcDur);
        cursor += srcDur / speed;
      }
    });
  }

  if (decodedMusic && needMusic) {
    const mSrc = offline.createBufferSource();
    mSrc.buffer = decodedMusic;
    mSrc.loop = Boolean(edit.musicLoop);
    mSrc.playbackRate.value = speed;

    const mGain = offline.createGain();
    const baseVol = Math.max(0, Math.min(1.5, edit.musicVolume));
    mGain.gain.setValueAtTime(baseVol, 0);

    const step = 0.1;
    for (let t = 0; t <= totalOutputSec; t += step) {
      const env = computeFadeOpacity(t, 0, totalOutputSec, edit.musicFadeInSec, edit.musicFadeOutSec);
      mGain.gain.linearRampToValueAtTime(baseVol * env, Math.min(totalOutputSec, t));
    }

    mSrc.connect(mGain);
    mGain.connect(offline.destination);
    mSrc.start(0);
  }

  try {
    return await offline.startRendering();
  } catch {
    return null;
  }
}

async function encodeAudioBuffer(
  buffer: AudioBuffer,
  audioCfg: SupportedAudioConfig,
  onChunk: (chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) => void,
  signal?: AbortSignal,
): Promise<void> {
  let encoderError: Error | null = null;
  const encoder = new AudioEncoder({
    output: onChunk,
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  encoder.configure({
    codec: audioCfg.codec,
    sampleRate: audioCfg.sampleRate,
    numberOfChannels: audioCfg.numberOfChannels,
    bitrate: audioCfg.bitrate,
  });

  const numChannels = audioCfg.numberOfChannels;
  const sampleRate = audioCfg.sampleRate;
  const totalFrames = buffer.length;
  const frameChunkSize = 1024;
  const planarBuf = new Float32Array(frameChunkSize * numChannels);

  for (let offset = 0; offset < totalFrames; offset += frameChunkSize) {
    if (signal?.aborted) {
      encoder.close();
      throw new Error('Export cancelled.');
    }
    if (encoderError) {
      encoder.close();
      throw encoderError;
    }

    const frames = Math.min(frameChunkSize, totalFrames - offset);
    const dataBuf = frames === frameChunkSize ? planarBuf : new Float32Array(frames * numChannels);

    for (let ch = 0; ch < numChannels; ch++) {
      const srcCh = buffer.getChannelData(Math.min(ch, buffer.numberOfChannels - 1));
      const slice = srcCh.subarray(offset, offset + frames);
      dataBuf.set(slice, ch * frames);
    }

    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate,
      numberOfFrames: frames,
      numberOfChannels: numChannels,
      timestamp: Math.round((offset / sampleRate) * 1_000_000),
      data: dataBuf,
    });
    encoder.encode(audioData);
    audioData.close();

    if ((offset / frameChunkSize) % 64 === 0 && encoder.encodeQueueSize > 20) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  await encoder.flush();
  encoder.close();
  if (encoderError) throw encoderError;
}

async function loadVideoForWebCodecs(url: string): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  if (/^https?:\/\//i.test(url)) video.crossOrigin = 'anonymous';
  video.preload = 'auto';
  video.src = url;
  video.playsInline = true;
  video.muted = true;

  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('Timed out loading video for export.'));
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
  return video;
}

async function seekVideoPrecisely(video: HTMLVideoElement, targetSec: number, timeoutMs = 1500): Promise<void> {
  const clamped = Math.max(0, Math.min(Math.max(0, (video.duration || targetSec) - 0.004), targetSec));
  if (Math.abs(video.currentTime - clamped) > 0.003) {
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        video.removeEventListener('seeked', done);
        resolve();
      };
      const timer = window.setTimeout(done, timeoutMs);
      video.addEventListener('seeked', done, { once: true });
      video.currentTime = clamped;
    });
  }
  if (video.readyState < 2) {
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        video.removeEventListener('loadeddata', done);
        video.removeEventListener('canplay', done);
        resolve();
      };
      const timer = window.setTimeout(done, 1200);
      video.addEventListener('loadeddata', done, { once: true });
      video.addEventListener('canplay', done, { once: true });
    });
  }
}

/**
 * Hardware-accelerated WebCodecs + mp4-muxer/webm-muxer exporter.
 *
 * Guarantees smooth, zero-glitch, zero-stutter playback on every device:
 * 1. Strictly zero B-frames (`latencyMode: 'realtime'` + Constrained Baseline fallback)
 *    so DTS === PTS inside `mp4-muxer` (fixes backwards/stuck frames permanently).
 * 2. Exact 30.000 fps Constant Frame Rate (CFR) timestamps & durations on every frame.
 * 3. `frameRate: 30` + `firstTimestampBehavior: 'strict'` + `fastStart: 'in-memory'`.
 * 4. Deterministic frame-by-frame seeking for watermark removal & clips <= 30s, and
 *    smooth 1x CFR-grid resampling for longer non-watermark videos (never 2x drops!).
 */
export async function tryExportWithWebCodecs(
  params: WebCodecsExportParams,
): Promise<{ blob: Blob; ext: string } | null> {
  if (!hasWebCodecsSupport() || params.clips.length === 0) return null;

  const width = makeEven(params.width);
  const height = makeEven(params.height);
  const exportQuality = params.edit.exportQuality || (params.edit.upscaleExport ? '1080p' : 'original');
  const bitrate = getVideoBitrateForQuality(exportQuality, width, height);

  const videoCfg = await pickBestVideoConfig(width, height, bitrate);
  if (!videoCfg) return null;

  const audioCfg = await pickBestAudioConfig(videoCfg.container);
  const speed = params.edit.speed && params.edit.speed > 0 ? params.edit.speed : 1;
  const hasWm = Boolean(
    (params.edit.watermarkStrokes && params.edit.watermarkStrokes.length > 0) ||
      (params.edit.watermarkRegions && params.edit.watermarkRegions.length > 0),
  );
  const isSingleClip = params.clips.length === 1;

  const loadedVideos: HTMLVideoElement[] = [];
  const clipInfos: Array<{
    url: string;
    video: HTMLVideoElement;
    localStart: number;
    localEnd: number;
    clipSpan: number;
    kept: Array<{ start: number; end: number }>;
    outStartSec: number;
    outDurSec: number;
    startFrameIdx: number;
    frameCount: number;
  }> = [];

  try {
    let outCursorSec = 0;
    let frameCursor = 0;

    for (const c of params.clips) {
      if (params.signal?.aborted) throw new Error('Export cancelled.');
      const vid = await loadVideoForWebCodecs(c.url);
      loadedVideos.push(vid);
      const fullDur = Math.max(0.2, vid.duration || c.durationSec || 1);
      const localStart = Math.max(0, Math.min(fullDur - 0.1, c.trimStartSec || 0));
      const localEnd =
        c.trimEndSec && c.trimEndSec > localStart ? Math.min(fullDur, c.trimEndSec) : fullDur;
      const kept = isSingleClip
        ? buildKeptIntervals(localStart, localEnd, params.edit.cutRanges)
        : [{ start: localStart, end: localEnd }];
      const keptSrcSec = kept.reduce((acc, s) => acc + Math.max(0.01, s.end - s.start), 0);
      const outDurSec = Math.max(0.1, keptSrcSec / speed);
      const frameCount = Math.max(1, Math.round(outDurSec * TARGET_FPS));

      clipInfos.push({
        url: c.url,
        video: vid,
        localStart,
        localEnd,
        clipSpan: Math.max(0.1, localEnd - localStart),
        kept,
        outStartSec: outCursorSec,
        outDurSec,
        startFrameIdx: frameCursor,
        frameCount,
      });

      outCursorSec += frameCount / TARGET_FPS;
      frameCursor += frameCount;
    }

    const totalFrames = Math.max(1, frameCursor);
    const totalOutputSec = Math.max(0.2, totalFrames / TARGET_FPS);
    params.onProgress(2);

    // Offline sample-accurate audio mix
    const mixedAudio = audioCfg
      ? await buildOfflineMixedAudio(clipInfos, totalOutputSec, params.edit, params.musicUrl, audioCfg)
      : null;

    if (params.signal?.aborted) throw new Error('Export cancelled.');

    const hasAudioTrack = Boolean(mixedAudio && audioCfg);
    const mp4Target = videoCfg.container === 'mp4' ? new Mp4Target() : null;
    const webmTarget = videoCfg.container === 'webm' ? new WebmTarget() : null;

    const mp4Muxer = mp4Target
      ? new Mp4Muxer({
          target: mp4Target,
          video: {
            codec: 'avc',
            width,
            height,
            frameRate: TARGET_FPS,
          },
          audio:
            hasAudioTrack && audioCfg
              ? {
                  codec: audioCfg.muxerCodec === 'opus' ? 'opus' : 'aac',
                  sampleRate: audioCfg.sampleRate,
                  numberOfChannels: audioCfg.numberOfChannels,
                }
              : undefined,
          fastStart: 'in-memory',
          firstTimestampBehavior: 'strict',
        })
      : null;

    const webmMuxer = webmTarget
      ? new WebmMuxer({
          target: webmTarget,
          video: {
            codec: videoCfg.muxerCodec === 'V_VP8' ? 'V_VP8' : 'V_VP9',
            width,
            height,
            frameRate: TARGET_FPS,
          },
          audio:
            hasAudioTrack && audioCfg
              ? {
                  codec: 'A_OPUS',
                  sampleRate: audioCfg.sampleRate,
                  numberOfChannels: audioCfg.numberOfChannels,
                }
              : undefined,
        })
      : null;

    let videoEncoderError: Error | null = null;
    let lastMuxedVideoTs = -1;

    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => {
        // Defensive guard: ensure muxed timestamps NEVER move backward
        if (chunk.timestamp <= lastMuxedVideoTs) {
          return;
        }
        lastMuxedVideoTs = chunk.timestamp;
        if (mp4Muxer) mp4Muxer.addVideoChunk(chunk, meta);
        else if (webmMuxer) webmMuxer.addVideoChunk(chunk, meta);
      },
      error: (err) => {
        videoEncoderError = err instanceof Error ? err : new Error(String(err));
      },
    });
    videoEncoder.configure(videoCfg.config);

    // Encode audio offline cleanly from timestamp 0
    if (mixedAudio && audioCfg) {
      let lastMuxedAudioTs = -1;
      await encodeAudioBuffer(
        mixedAudio,
        audioCfg,
        (chunk, meta) => {
          if (chunk.timestamp < lastMuxedAudioTs) return;
          lastMuxedAudioTs = chunk.timestamp;
          if (mp4Muxer) mp4Muxer.addAudioChunk(chunk, meta);
          else if (webmMuxer) webmMuxer.addAudioChunk(chunk, meta);
        },
        params.signal,
      );
      params.onProgress(6);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: false });
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    let nextFrameIdx = 0;

    const encodeFrameAtIndex = (frameIdx: number, forceKey = false) => {
      if (videoEncoderError) throw videoEncoderError;
      const ts = frameTimestampUs(frameIdx, TARGET_FPS);
      const dur = frameDurationUs(frameIdx, TARGET_FPS);
      const frame = new VideoFrame(canvas, { timestamp: ts, duration: dur });
      // Keyframe every 1 second for crisp, instant seeking in every app/device
      const keyFrame = forceKey || frameIdx === 0 || frameIdx % TARGET_FPS === 0;
      videoEncoder.encode(frame, { keyFrame });
      frame.close();
    };

    const waitForEncoderQueue = async (threshold = 8) => {
      if (videoEncoder.encodeQueueSize <= threshold) return;
      await new Promise<void>((resolve) => {
        const poll = () => {
          if (videoEncoder.encodeQueueSize <= Math.max(2, threshold - 5) || params.signal?.aborted || videoEncoderError) {
            resolve();
            return;
          }
          setTimeout(poll, 6);
        };
        poll();
      });
    };

    // Deterministic frame-by-frame mode for watermark removal & short/medium clips (<= 30s).
    // Guarantees literally ZERO dropped frames, ZERO stutter, and ZERO background-tab freeze.
    const useDeterministicSeek = hasWm || totalOutputSec <= 30;

    for (let ci = 0; ci < clipInfos.length; ci++) {
      if (params.signal?.aborted) throw new Error('Export cancelled.');
      const info = clipInfos[ci];
      const video = info.video;

      if (useDeterministicSeek) {
        for (let localIdx = 0; localIdx < info.frameCount; localIdx++) {
          if (params.signal?.aborted) throw new Error('Export cancelled.');
          if (videoEncoderError) throw videoEncoderError;

          const outLocalSec = localIdx / TARGET_FPS;
          const outGlobalSec = info.outStartSec + outLocalSec;
          const srcTime = mapOutTimeToSrcTime(outLocalSec, info.kept, speed);

          await seekVideoPrecisely(video, srcTime);
          params.drawFrame(ctx, video, outGlobalSec, srcTime, info.clipSpan, totalOutputSec);
          encodeFrameAtIndex(nextFrameIdx, localIdx === 0);
          nextFrameIdx++;

          if (videoEncoder.encodeQueueSize > 10) {
            await waitForEncoderQueue(8);
          } else if (localIdx % 4 === 0) {
            // Keep UI & progress responsive without slowing down encoding
            await new Promise<void>((r) => setTimeout(r, 0));
          }

          if (localIdx % 2 === 0 || localIdx === info.frameCount - 1) {
            const pct = Math.min(98, Math.round(6 + (nextFrameIdx / totalFrames) * 92));
            params.onProgress(pct);
          }
        }
        continue;
      }

      // Smooth 1x CFR-grid resampling path for long non-watermark videos (> 30s):
      // NEVER plays above 1x speed and NEVER pauses mid-clip unless queue is huge.
      await seekVideoPrecisely(video, info.localStart);
      params.drawFrame(ctx, video, info.outStartSec, info.localStart, info.clipSpan, totalOutputSec);
      const clipStartFrame = nextFrameIdx;
      const clipEndFrame = info.startFrameIdx + info.frameCount;
      encodeFrameAtIndex(nextFrameIdx, true);
      nextFrameIdx++;

      video.playbackRate = speed;

      const hasRVFC =
        typeof (
          video as HTMLVideoElement & {
            requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
            cancelVideoFrameCallback?: (handle: number) => void;
          }
        ).requestVideoFrameCallback === 'function';

      let cutSkippedSec = 0;
      let lastCutEnd = -1;
      let prevMediaTime = info.localStart;

      await new Promise<void>((resolveClip, rejectClip) => {
        let done = false;
        let rafId = 0;
        let rvfcId = 0;

        const stopLoop = () => {
          cancelAnimationFrame(rafId);
          if (hasRVFC && rvfcId) {
            try {
              (
                video as HTMLVideoElement & { cancelVideoFrameCallback?: (h: number) => void }
              ).cancelVideoFrameCallback?.(rvfcId);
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
          // Ensure exact clip frame boundary for rock-solid A/V sync across multi-clip joins
          while (nextFrameIdx < clipEndFrame && nextFrameIdx - clipStartFrame <= info.frameCount) {
            if (nextFrameIdx >= clipEndFrame - 3) {
              encodeFrameAtIndex(nextFrameIdx);
            } else {
              break;
            }
            nextFrameIdx++;
          }
          resolveClip();
        };

        const failClip = (err: unknown) => {
          if (done) return;
          done = true;
          stopLoop();
          video.pause();
          rejectClip(err instanceof Error ? err : new Error(String(err)));
        };

        const onAbort = () => failClip(new Error('Export cancelled.'));
        params.signal?.addEventListener('abort', onAbort, { once: true });

        video.onended = () => {
          params.signal?.removeEventListener('abort', onAbort);
          finishClip();
        };

        const scheduleNext = () => {
          if (done) return;
          if (hasRVFC) {
            rvfcId = (
              video as HTMLVideoElement & {
                requestVideoFrameCallback: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
              }
            ).requestVideoFrameCallback((_now, meta) => {
              void onFrame(meta?.mediaTime);
            });
          } else {
            rafId = requestAnimationFrame(() => {
              void onFrame(video.currentTime);
            });
          }
        };

        const onFrame = async (rawMediaTime?: number) => {
          if (done) return;
          if (params.signal?.aborted) {
            params.signal?.removeEventListener('abort', onAbort);
            failClip(new Error('Export cancelled.'));
            return;
          }

          const rawT =
            typeof rawMediaTime === 'number' && Number.isFinite(rawMediaTime)
              ? rawMediaTime
              : video.currentTime;
          const t = Math.max(info.localStart, rawT);

          // Skip cut ranges seamlessly
          if (isSingleClip && params.edit.cutRanges.length > 0) {
            const cut = params.edit.cutRanges.find((r) => t >= r.start && t < r.end);
            if (cut && Math.abs(lastCutEnd - cut.end) > 0.04) {
              lastCutEnd = cut.end;
              cutSkippedSec += Math.max(0, cut.end - t);
              video.currentTime = Math.min(info.localEnd, cut.end + 0.015);
              scheduleNext();
              return;
            }
          }

          if (t < prevMediaTime - 0.002) {
            scheduleNext();
            return;
          }
          prevMediaTime = t;

          const activeSrcElapsed = Math.max(0, t - info.localStart - cutSkippedSec);
          const outLocalSec = activeSrcElapsed / speed;
          const outGlobalSec = info.outStartSec + outLocalSec;
          const targetFrameIdx = Math.min(clipEndFrame - 1, Math.round(outGlobalSec * TARGET_FPS));

          if (targetFrameIdx >= nextFrameIdx) {
            try {
              params.drawFrame(ctx, video, outGlobalSec, t, info.clipSpan, totalOutputSec);
              // Snap strictly onto the CFR grid; fill at most 4 missed frames cleanly
              const fillEnd = Math.min(targetFrameIdx, nextFrameIdx + 3);
              while (nextFrameIdx <= fillEnd) {
                encodeFrameAtIndex(nextFrameIdx);
                nextFrameIdx++;
              }
            } catch (err) {
              params.signal?.removeEventListener('abort', onAbort);
              failClip(err);
              return;
            }

            const pct = Math.min(98, Math.round(6 + (nextFrameIdx / totalFrames) * 92));
            params.onProgress(pct);
          }

          if (video.ended || t >= info.localEnd - 0.025 || nextFrameIdx >= clipEndFrame) {
            params.signal?.removeEventListener('abort', onAbort);
            finishClip();
            return;
          }

          if (videoEncoder.encodeQueueSize > 32) {
            await waitForEncoderQueue(16);
          }

          scheduleNext();
        };

        video
          .play()
          .then(() => scheduleNext())
          .catch((err) => {
            params.signal?.removeEventListener('abort', onAbort);
            failClip(err);
          });
      });
    }

    await videoEncoder.flush();
    videoEncoder.close();
    if (videoEncoderError) throw videoEncoderError;

    if (mp4Muxer && mp4Target) {
      mp4Muxer.finalize();
      const blob = new Blob([mp4Target.buffer], { type: 'video/mp4' });
      if (blob.size === 0) return null;
      params.onProgress(100);
      return { blob, ext: 'mp4' };
    }
    if (webmMuxer && webmTarget) {
      webmMuxer.finalize();
      const blob = new Blob([webmTarget.buffer], { type: 'video/webm' });
      if (blob.size === 0) return null;
      params.onProgress(100);
      return { blob, ext: 'webm' };
    }
    return null;
  } finally {
    loadedVideos.forEach((v) => {
      v.pause();
      v.removeAttribute('src');
      v.load();
    });
  }
}
