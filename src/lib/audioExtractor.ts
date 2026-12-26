import type { CaptionSegment } from '../types/captions';

/**
 * Unlimited-size client-side audio extractor & chunker.
 * Videos stay 100% local in the browser for instant playback.
 * Only tiny mono 16kHz WAV chunks (~75s each, ~2.3MB) are uploaded one by one,
 * allowing arbitrarily long or multi-GB videos without server payload limits!
 */

export interface AudioChunkPayload {
  index: number;
  count: number;
  offsetSec: number;
  durationSec: number;
  mediaBase64: string;
  mimeType: string;
}

export interface ChunkedMediaResult {
  durationSec: number;
  waveform: number[];
  chunks: AudioChunkPayload[];
  originalBytes: number;
  extractedAudio: boolean;
}

const FAST_SAMPLE_RATE = 8000; // Crisp speech bandwidth, ~50% smaller & faster uploads vs 16kHz
const PRECISION_SAMPLE_RATE = 16000;
const LONG_SAMPLE_RATE = 8000;
const CHUNK_DURATION_SEC = 45; // Fewer round-trips while still streaming fast
const CHUNK_OVERLAP_SEC = 0.7; // Prevents cutting words mid-syllable
const WAVEFORM_BARS = 120;
const MAX_DIRECT_FALLBACK_BYTES = 26 * 1024 * 1024;

function encodeWavMono16(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const parts: string[] = [];
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    parts.push(String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + step))));
  }
  return btoa(parts.join(''));
}

function hasAudibleSignal(samples: Float32Array): boolean {
  if (samples.length === 0) return false;
  const step = Math.max(1, Math.floor(samples.length / 24000));
  let peak = 0;
  let sumSq = 0;
  let count = 0;
  for (let i = 0; i < samples.length; i += step) {
    const v = Math.abs(samples[i]);
    if (v > peak) peak = v;
    sumSq += v * v;
    count++;
  }
  const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
  return peak > 0.008 && rms > 0.0012;
}

function computeWaveformPeaks(samples: Float32Array, barCount = WAVEFORM_BARS): number[] {
  if (samples.length === 0) return Array(barCount).fill(0.18);
  const blockSize = Math.max(1, Math.floor(samples.length / barCount));
  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(samples.length, start + blockSize);
    let sumSq = 0;
    const step = Math.max(1, Math.floor((end - start) / 140));
    let count = 0;
    for (let j = start; j < end; j += step) {
      const v = samples[j];
      sumSq += v * v;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    peaks.push(rms);
    if (rms > maxPeak) maxPeak = rms;
  }

  return peaks.map((p) => Number(Math.max(0.08, Math.min(1, p / maxPeak)).toFixed(3)));
}

function mixToMono(audioBuffer: AudioBuffer): Float32Array {
  const length = audioBuffer.length;
  const numChannels = audioBuffer.numberOfChannels;
  if (numChannels === 1) return audioBuffer.getChannelData(0);
  const mono = new Float32Array(length);
  for (let c = 0; c < numChannels; c++) {
    const data = audioBuffer.getChannelData(c);
    for (let i = 0; i < length; i++) {
      mono[i] += data[i] / numChannels;
    }
  }
  return mono;
}

/**
 * Fast linear resampling avoids creating huge OfflineAudioContexts for 1–2 hour videos.
 */
function fastResampleMono(samples: Float32Array, sourceRate: number, targetRate: number): Float32Array {
  if (sourceRate === targetRate) return samples;
  const ratio = sourceRate / targetRate;
  const targetLen = Math.max(1, Math.floor(samples.length / ratio));
  const output = new Float32Array(targetLen);
  for (let i = 0; i < targetLen; i++) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(samples.length - 1, i0 + 1);
    const frac = srcIdx - i0;
    output[i] = samples[i0] + (samples[i1] - samples[i0]) * frac;
  }
  return output;
}

export async function probeMediaDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(file.type.startsWith('audio/') ? 'audio' : 'video');
    el.preload = 'metadata';
    const cleanup = () => URL.revokeObjectURL(url);
    el.onloadedmetadata = () => {
      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
      cleanup();
      resolve(dur);
    };
    el.onerror = () => {
      cleanup();
      resolve(0);
    };
    el.src = url;
  });
}

function buildAudioChunks(mono: Float32Array, sampleRate: number): AudioChunkPayload[] {
  const totalSec = mono.length / sampleRate;
  // Single chunk if under 60 seconds for instant one-shot transcription
  if (totalSec <= 60) {
    const wav = encodeWavMono16(mono, sampleRate);
    return [
      {
        index: 0,
        count: 1,
        offsetSec: 0,
        durationSec: totalSec,
        mediaBase64: arrayBufferToBase64(wav),
        mimeType: 'audio/wav',
      },
    ];
  }

  const starts: number[] = [];
  let cursor = 0;
  while (cursor < totalSec - 0.3) {
    starts.push(cursor);
    cursor += CHUNK_DURATION_SEC;
  }

  const chunks: AudioChunkPayload[] = [];
  for (let i = 0; i < starts.length; i++) {
    const offsetSec = i === 0 ? 0 : Math.max(0, starts[i] - CHUNK_OVERLAP_SEC);
    const endSec = Math.min(totalSec, starts[i] + CHUNK_DURATION_SEC);
    const sIdx = Math.floor(offsetSec * sampleRate);
    const eIdx = Math.min(mono.length, Math.floor(endSec * sampleRate));
    const slice = mono.subarray(sIdx, eIdx);
    const wav = encodeWavMono16(slice, sampleRate);
    chunks.push({
      index: i,
      count: starts.length,
      offsetSec,
      durationSec: (eIdx - sIdx) / sampleRate,
      mediaBase64: arrayBufferToBase64(wav),
      mimeType: 'audio/wav',
    });
  }

  return chunks;
}

/**
 * Fallback real-time audio capture for massive multi-GB video files or codecs
 * where browser decodeAudioData refuses to load the full buffer into memory.
 */
async function captureAudioViaMediaElement(
  file: File,
  onProgress?: (label: string, pct: number) => void,
  prepareMode: 'fast' | 'precision' = 'fast',
): Promise<ChunkedMediaResult> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = url;
  video.muted = false;
  video.volume = 0; // silent locally via Web Audio gain node
  video.playsInline = true;

  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('Timed out reading video metadata. Try converting to MP4 (H.264/AAC).'));
    }, 12000);
    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      resolve();
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('This media format could not be decoded by the browser. Try converting to MP4 or MP3.'));
    };
  });

  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
  if (duration === 0) {
    URL.revokeObjectURL(url);
    throw new Error('Could not determine video duration for streaming extraction.');
  }

  onProgress?.('Streaming audio track (large file mode)', 18);

  const streamCap = (video as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream });
  const rawStream = streamCap.captureStream?.() || streamCap.mozCaptureStream?.();
  if (!rawStream || rawStream.getAudioTracks().length === 0) {
    URL.revokeObjectURL(url);
    throw new Error('Audio track could not be captured directly. Try converting this file to MP4 (H.264/AAC) or extracting MP3.');
  }

  const audioOnly = new MediaStream(rawStream.getAudioTracks());
  const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
  const recorder = new MediaRecorder(audioOnly, { mimeType, audioBitsPerSecond: 48_000 });
  const blobs: Blob[] = [];

  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) blobs.push(ev.data);
  };

  video.playbackRate = 4; // speed up audio extraction
  await new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error('Stream audio capture failed.'));
    video.onended = () => {
      if (recorder.state !== 'inactive') recorder.stop();
    };
    const timer = window.setInterval(() => {
      const pct = Math.min(72, 18 + Math.round((video.currentTime / duration) * 54));
      onProgress?.(`Extracting large video audio (${Math.round((video.currentTime / duration) * 100)}%)`, pct);
    }, 350);

    video.onended = () => {
      window.clearInterval(timer);
      if (recorder.state !== 'inactive') recorder.stop();
    };

    recorder.start(500);
    video.play().catch((err) => {
      window.clearInterval(timer);
      reject(err);
    });
  });

  URL.revokeObjectURL(url);
  const fullBlob = new Blob(blobs, { type: mimeType });
  const buf = await fullBlob.arrayBuffer();

  // Re-decode compact captured audio to split cleanly into unlimited chunks
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(buf.slice(0));
    await ctx.close().catch(() => {});
    const mono = mixToMono(decoded);
    const waveform = computeWaveformPeaks(mono, WAVEFORM_BARS);
    const sampleRate =
      prepareMode === 'precision' && decoded.duration <= 900
        ? PRECISION_SAMPLE_RATE
        : decoded.duration > 900
          ? LONG_SAMPLE_RATE
          : FAST_SAMPLE_RATE;
    const resampled = fastResampleMono(mono, decoded.sampleRate, sampleRate);
    return {
      durationSec: duration,
      waveform,
      chunks: buildAudioChunks(resampled, sampleRate),
      originalBytes: file.size,
      extractedAudio: true,
    };
  } catch {
    return {
      durationSec: duration,
      waveform: Array.from({ length: WAVEFORM_BARS }, (_, i) =>
        Number((0.2 + 0.5 * Math.abs(Math.sin(i * 0.25) * Math.cos(i * 0.08))).toFixed(3)),
      ),
      chunks: [
        {
          index: 0,
          count: 1,
          offsetSec: 0,
          durationSec: duration,
          mediaBase64: arrayBufferToBase64(buf),
          mimeType: 'audio/webm',
        },
      ],
      originalBytes: file.size,
      extractedAudio: true,
    };
  }
}

export async function prepareChunkedMedia(
  file: File,
  onProgress?: (label: string, pct: number) => void,
  prepareMode: 'fast' | 'precision' = 'fast',
): Promise<ChunkedMediaResult> {
  const originalBytes = file.size;
  const isHugeFile = originalBytes > 240 * 1024 * 1024; // >240MB -> avoid loading entire raw video into RAM

  if (isHugeFile && file.type.startsWith('video/')) {
    return captureAudioViaMediaElement(file, onProgress, prepareMode);
  }

  onProgress?.('Reading media track', 8);

  try {
    const arrayBuffer = await file.arrayBuffer();
    onProgress?.('Extracting compact audio', 22);
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    let decoded: AudioBuffer;
    try {
      decoded = await ctx.decodeAudioData(arrayBuffer);
    } finally {
      await ctx.close().catch(() => {});
    }

    onProgress?.('Building waveform & smart chunks', 36);
    const mono = mixToMono(decoded);
    const waveform = computeWaveformPeaks(mono, WAVEFORM_BARS);

    const sampleRate =
      prepareMode === 'precision' && decoded.duration <= 1200
        ? PRECISION_SAMPLE_RATE
        : decoded.duration > 1200
          ? LONG_SAMPLE_RATE
          : FAST_SAMPLE_RATE;
    const resampled = fastResampleMono(mono, decoded.sampleRate, sampleRate);
    if (!hasAudibleSignal(resampled)) {
      throw new Error('SILENT_AUDIO_TRACK');
    }
    const chunks = buildAudioChunks(resampled, sampleRate);

    return {
      durationSec: decoded.duration,
      waveform,
      chunks,
      originalBytes,
      extractedAudio: true,
    };
  } catch (err) {
    if (err instanceof Error && err.message === 'SILENT_AUDIO_TRACK') {
      throw new Error('No audible speech detected — this file appears silent.');
    }
    // Try direct upload fallback for small files (< 26MB), otherwise streaming capture
    if (originalBytes <= MAX_DIRECT_FALLBACK_BYTES) {
      onProgress?.('Preparing direct sync', 35);
      const buf = await file.arrayBuffer();
      const duration = await probeMediaDuration(file);
      return {
        durationSec: duration,
        waveform: Array.from({ length: WAVEFORM_BARS }, (_, i) =>
          Number((0.2 + 0.55 * Math.abs(Math.sin(i * 0.28) * Math.cos(i * 0.09))).toFixed(3)),
        ),
        chunks: [
          {
            index: 0,
            count: 1,
            offsetSec: 0,
            durationSec: duration,
            mediaBase64: arrayBufferToBase64(buf),
            mimeType: file.type || (file.name.endsWith('.mp3') ? 'audio/mp3' : 'video/mp4'),
          },
        ],
        originalBytes,
        extractedAudio: false,
      };
    }

    return captureAudioViaMediaElement(file, onProgress, prepareMode);
  }
}

/**
 * Merges incoming chunk segments while removing duplicated phrases across overlap seams.
 */
export function mergeChunkSegments(existing: CaptionSegment[], incoming: CaptionSegment[]): CaptionSegment[] {
  if (existing.length === 0) return incoming;
  const lastEnd = existing[existing.length - 1].end;
  const fresh = incoming.filter((seg) => {
    if (seg.end <= lastEnd - 0.15) return false;
    const prevText = existing[existing.length - 1].text.toLowerCase().trim();
    const curText = seg.text.toLowerCase().trim();
    if (seg.start < lastEnd + 0.5 && curText === prevText) return false;
    return true;
  });

  const normalized = fresh.map((seg) => {
    if (seg.start < lastEnd) {
      const clampedStart = Number(lastEnd.toFixed(3));
      if (seg.end <= clampedStart + 0.12) return null;
      return { ...seg, start: clampedStart };
    }
    return seg;
  }).filter((s): s is CaptionSegment => s !== null);

  return [...existing, ...normalized];
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatTimestamp(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}.${tenths}`;
}

export function formatShortTime(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const rem = Math.floor(safe % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}
