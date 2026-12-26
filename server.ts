import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared Gemini client for structured alignment, translation, and fast caption sync
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for gemini-3.5-transcribe precision pass
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ALLOWED_MEDIA_MIME_PREFIXES = ['audio/', 'video/'];
const ALLOWED_EXACT_MIMES = new Set([
  'audio/wav',
  'audio/x-wav',
  'audio/mp3',
  'audio/mpeg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/ogg',
  'audio/webm',
  'audio/flac',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/mpeg',
  'video/ogg',
  'video/x-msvideo',
  'video/3gpp',
]);

interface WordTimingInput {
  word: string;
  start: number;
  end: number;
}

interface SegmentInput {
  id?: string;
  start: number;
  end: number;
  text: string;
  speaker?: string;
  words?: WordTimingInput[];
}

function normalizeMimeType(mime: string): string {
  const base = (mime || '').split(';')[0].trim().toLowerCase();
  if (base === 'audio/x-wav') return 'audio/wav';
  if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
  if (base === 'audio/mp3') return 'audio/mp3';
  return base;
}

function buildWordsFromText(text: string, start: number, end: number): WordTimingInput[] {
  const tokens = text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return [];
  const safeStart = Math.max(0, Number.isFinite(start) ? start : 0);
  const safeEnd = Math.max(safeStart + 0.25, Number.isFinite(end) ? end : safeStart + tokens.length * 0.35);
  const totalWeight = tokens.reduce((sum, w) => sum + Math.max(1, w.replace(/[^\p{L}\p{N}]/gu, '').length), 0);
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

function sanitizeSegments(
  raw: SegmentInput[],
  maxDuration?: number,
  offsetSec = 0,
): Array<{
  id: string;
  start: number;
  end: number;
  text: string;
  speaker?: string;
  words: WordTimingInput[];
}> {
  const cleaned: Array<{
    id: string;
    start: number;
    end: number;
    text: string;
    speaker?: string;
    words: WordTimingInput[];
  }> = [];

  const safeOffset = Number.isFinite(offsetSec) && offsetSec > 0 ? offsetSec : 0;
  let prevEnd = 0;

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    const text = String(item?.text ?? '').trim().replace(/\s+/g, ' ');
    if (!text) continue;

    let start = Number(item.start);
    let end = Number(item.end);
    if (!Number.isFinite(start) || start < 0) start = prevEnd;
    if (!Number.isFinite(end) || end <= start) end = start + Math.max(0.7, text.split(/\s+/).length * 0.34);

    if (maxDuration && Number.isFinite(maxDuration) && maxDuration > 0) {
      start = Math.min(start, Math.max(0, maxDuration - 0.1));
      end = Math.min(end, maxDuration);
      if (end <= start) end = Math.min(maxDuration, start + 0.2);
    }

    if (start < prevEnd && cleaned.length > 0) {
      const overlap = prevEnd - start;
      if (overlap < 0.85) {
        start = prevEnd;
        if (end <= start) end = start + 0.35;
      }
    }

    start = Number(start.toFixed(3));
    end = Number(Math.max(start + 0.15, end).toFixed(3));
    prevEnd = end;

    const absStart = Number((start + safeOffset).toFixed(3));
    const absEnd = Number((end + safeOffset).toFixed(3));

    let words: WordTimingInput[] = [];
    if (Array.isArray(item.words) && item.words.length > 0) {
      const validWords = item.words
        .map((w) => ({
          word: String(w?.word ?? '').trim(),
          start: Number(w?.start),
          end: Number(w?.end),
        }))
        .filter((w) => w.word.length > 0 && Number.isFinite(w.start) && Number.isFinite(w.end) && w.end > w.start);

      if (validWords.length >= Math.max(1, Math.floor(text.split(/\s+/).length * 0.6))) {
        words = validWords.map((w) => ({
          word: w.word,
          start: Number((Math.max(start, Math.min(end, w.start)) + safeOffset).toFixed(3)),
          end: Number((Math.max(start, Math.min(end, w.end)) + safeOffset).toFixed(3)),
        }));
      }
    }
    if (words.length === 0) {
      words = buildWordsFromText(text, absStart, absEnd);
    }

    cleaned.push({
      id: item.id && typeof item.id === 'string' ? item.id : `seg-${Math.round(safeOffset * 10)}-${i + 1}-${Date.now()}`,
      start: absStart,
      end: absEnd,
      text,
      speaker: item.speaker ? String(item.speaker).trim() : undefined,
      words,
    });
  }

  return cleaned;
}

function buildLanguageAndScriptRules(languageHint: string, scriptMode: string): string {
  const lang = (languageHint || 'auto').trim();
  const mode = (scriptMode || 'native').trim().toLowerCase();

  const isHinglishSelected = /hinglish/i.test(lang) || mode === 'hinglish';
  const isTanglish = /tanglish/i.test(lang) || mode === 'tanglish';
  const isManglish = /manglish/i.test(lang) || mode === 'manglish';
  const isBanglish = /banglish/i.test(lang) || mode === 'banglish';
  const isTenglish = /tenglish/i.test(lang) || mode === 'tenglish';

  if (isHinglishSelected) {
    return [
      'CRITICAL LANGUAGE & SCRIPT RULE — HINGLISH (Roman Hindi + English):',
      'Write ALL Hindi words in clean, natural conversational Latin/Roman alphabet (e.g., "Yaar ye app bahut fast aur accurate hai, ekdum next level!").',
      'Keep English words spelled accurately in standard English.',
      'NEVER output Devanagari script (do NOT write हिन्दी). Use pure Roman letters only so creators on Reels/YouTube Shorts can read it immediately.',
      'Set detected language field to "Hinglish".',
    ].join(' ');
  }

  if (isTanglish) {
    return [
      'CRITICAL SCRIPT RULE — TANGLISH (Roman Tamil + English):',
      'Write Tamil speech naturally in clean Latin/Roman letters blended with English words (e.g., "Intha trick romba useful ah irukkum").',
      'NEVER output Tamil Unicode script. Set language to "Tanglish".',
    ].join(' ');
  }

  if (isManglish) {
    return [
      'CRITICAL SCRIPT RULE — MANGLISH (Roman Malayalam + English):',
      'Write Malayalam speech naturally in clean Latin/Roman letters blended with English words (e.g., "Ith valare fast aanu, try cheyyu").',
      'NEVER output Malayalam Unicode script. Set language to "Manglish".',
    ].join(' ');
  }

  if (isBanglish) {
    return [
      'CRITICAL SCRIPT RULE — BANGLISH (Roman Bengali + English):',
      'Write Bengali speech naturally in clean Latin/Roman letters blended with English words (e.g., "Ei trick ta khub bhalo kaaj korbe").',
      'NEVER output Bengali Unicode script. Set language to "Banglish".',
    ].join(' ');
  }

  if (isTenglish) {
    return [
      'CRITICAL SCRIPT RULE — TENGLISH (Roman Telugu + English):',
      'Write Telugu speech naturally in clean Latin/Roman letters blended with English words (e.g., "Ee feature chala fast ga work chestundi").',
      'NEVER output Telugu Unicode script. Set language to "Tenglish".',
    ].join(' ');
  }

  if (mode === 'romanized') {
    const base = lang !== 'auto' ? `Spoken language is ${lang}. ` : 'Auto-detect the spoken language. ';
    return `${base}Write ALL captions transliterated into clean, natural Roman/English alphabet (phonetic readability for social media). Keep English words intact. Do NOT output non-Latin scripts.`;
  }

  if (lang !== 'auto') {
    return `The spoken language is ${lang}. Transcribe accurately in ${lang} using its natural script and authentic punctuation.`;
  }

  return 'Auto-detect the exact spoken language (supporting 55+ global languages plus Hindi/English, Tamil/English, Malayalam/English code-switching). Transcribe verbatim in the spoken language without translating.';
}

function safeParseJson<T>(rawText: string | undefined, fallback: T): T {
  if (!rawText) return fallback;
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function formatApiError(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; statusCode?: number; message?: string };
  const msg = e?.message || 'Unexpected transcription error.';
  const status = e?.status || e?.statusCode || 500;

  if (/API_KEY_INVALID|API key not valid/i.test(msg) || (status === 400 && /key/i.test(msg))) {
    return { status: 400, message: 'API key is invalid or missing. Please verify it in Settings > Secrets.' };
  }
  if (status === 403 || /PERMISSION_DENIED/i.test(msg)) {
    return { status: 403, message: 'Permission denied by the AI service. Please check your API key in Settings > Secrets.' };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    return { status: 429, message: 'Rate limit reached. Retrying shortly or check your billing quota in Settings > Secrets.' };
  }
  if (status === 413 || /too large|payload/i.test(msg)) {
    return { status: 413, message: 'This audio chunk is too large. SnapyFlow will automatically use smaller chunks.' };
  }
  return { status: status >= 400 && status < 600 ? status : 500, message: msg };
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const e = err as { status?: number; message?: string };
    const retryable = e?.status === 429 || e?.status === 503 || /temporarily unavailable|ECONNRESET|timeout/i.test(e?.message || '');
    if (retries > 0 && retryable) {
      await new Promise((r) => setTimeout(r, 1100 * (3 - retries)));
      return withRetry(fn, retries - 1);
    }
    throw err;
  }
}

function buildCaptionSchema(includeSpeakers: boolean, includeSummary: boolean) {
  const segProps: Record<string, { type: string; description: string }> = {
    start: { type: 'number', description: 'Start seconds in chunk.' },
    end: { type: 'number', description: 'End seconds in chunk.' },
    text: { type: 'string', description: 'Caption text.' },
  };
  if (includeSpeakers) {
    segProps.speaker = { type: 'string', description: 'Speaker label.' };
  }
  const props: Record<string, unknown> = {
    language: { type: 'string', description: 'Detected language name.' },
    segments: {
      type: 'array',
      items: {
        type: 'object',
        properties: segProps,
        required: ['start', 'end', 'text'],
      },
    },
  };
  if (includeSummary) {
    props.summary = { type: 'string', description: 'Brief 1-line summary.' };
  }
  return {
    type: 'object',
    properties: props,
    required: ['language', 'segments'],
  };
}

const CAPTION_SCHEMA = buildCaptionSchema(true, false);

const TRANSLATE_SCHEMA = {
  type: 'object',
  properties: {
    language: { type: 'string' },
    segments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          text: { type: 'string' },
        },
        required: ['id', 'text'],
      },
    },
  },
  required: ['segments'],
};

const app = express();
app.use(express.json({ limit: '50mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'snapyflow', chunked: true });
});

app.post('/api/transcribe', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({ error: 'Server API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.' });
    return;
  }

  const startedAt = Date.now();
  try {
    const {
      mediaBase64,
      mimeType,
      durationSec,
      chunkOffsetSec = 0,
      chunkIndex = 0,
      chunkCount = 1,
      mode = 'fast',
      languageHint = 'auto',
      scriptMode = 'native',
      maxWordsPerCue = 5,
      includeSpeakers = false,
      allowSilentChunk = false,
    } = req.body ?? {};

    if (!mediaBase64 || typeof mediaBase64 !== 'string') {
      res.status(400).json({ error: 'No audio or video data received.' });
      return;
    }

    const cleanMime = normalizeMimeType(String(mimeType || 'audio/wav'));
    if (!ALLOWED_EXACT_MIMES.has(cleanMime) && !ALLOWED_MEDIA_MIME_PREFIXES.some((p) => cleanMime.startsWith(p))) {
      res.status(400).json({ error: `Unsupported media format: ${cleanMime}.` });
      return;
    }

    const pureBase64 = mediaBase64.includes(',') ? mediaBase64.split(',')[1] : mediaBase64;
    if (pureBase64.length < 100) {
      res.status(400).json({ error: 'The uploaded audio track appears empty.' });
      return;
    }

    const isVideo = cleanMime.startsWith('video/');
    const clampedWords = Math.max(1, Math.min(16, Number(maxWordsPerCue) || 5));
    const safeDuration = Number(durationSec) > 0 ? Number(durationSec) : undefined;
    const safeOffset = Number.isFinite(Number(chunkOffsetSec)) ? Number(chunkOffsetSec) : 0;

    const langRule = buildLanguageAndScriptRules(String(languageHint || 'auto'), String(scriptMode || 'native'));

    let verbatimTranscript = '';

    // Two-pass precision pipeline using dedicated gemini-3.5-transcribe on v1beta
    if (mode === 'precision' && !isVideo) {
      const transcribeResult = await withRetry(() =>
        audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            { type: 'audio', mime_type: cleanMime, data: pureBase64 },
            {
              type: 'text',
              text: `${langRule} Produce a verbatim, accurately punctuated transcription capturing every word, slang, brand name, and technical term.`,
            },
          ],
          store: false,
        }),
      );
      verbatimTranscript = (transcribeResult.output_text || '').trim();
    }

    const speakerInstruction = includeSpeakers
      ? 'Label speakers as "Speaker 1", "Speaker 2", etc.'
      : '';

    const durationInstruction = safeDuration
      ? `Clip length: ${safeDuration.toFixed(2)}s. Timestamps 0.00..${safeDuration.toFixed(2)}.`
      : 'Timestamps start at 0.';

    const promptLines = [
      `Transcribe chunk ${Number(chunkIndex) + 1}/${Math.max(1, Number(chunkCount))} with accurate subtitle timing.`,
      langRule,
      speakerInstruction,
      durationInstruction,
      `Target ~${clampedWords} words per cue. Natural clause breaks. If there is only silence, background noise, or music with NO clear spoken words, return an empty segments array []. NEVER invent or guess dialogue.`,
    ].filter(Boolean);

    if (verbatimTranscript) {
      promptLines.push('', 'Verbatim reference (keep exact words/script):', verbatimTranscript);
    }

    const dynamicSchema = buildCaptionSchema(Boolean(includeSpeakers), Number(chunkIndex) === 0);

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: [
          isVideo
            ? { type: 'video', mime_type: cleanMime, data: pureBase64 }
            : { type: 'audio', mime_type: cleanMime, data: pureBase64 },
          { type: 'text', text: promptLines.join('\n') },
        ],
        system_instruction:
          'Fast accurate subtitle timer. Return strictly valid JSON only. Never hallucinate words on silence or music — return {"language":"Unknown","segments":[]}. Preserve requested Romanized scripts (Hinglish/Tanglish/Manglish).',
        generation_config: {
          thinking_level: mode === 'precision' ? 'low' : 'minimal',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: dynamicSchema,
        },
        store: false,
      }),
    );

    const parsed = safeParseJson<{
      language?: string;
      summary?: string;
      segments?: SegmentInput[];
    }>(interaction.output_text, {});

    const segments = sanitizeSegments(Array.isArray(parsed.segments) ? parsed.segments : [], safeDuration, safeOffset);

    if (segments.length === 0 && !allowSilentChunk) {
      res.status(422).json({
        error: 'No clear speech was detected in this clip. Make sure the video has audible dialogue.',
      });
      return;
    }

    res.json({
      language: parsed.language || (languageHint === 'auto' ? 'English' : String(languageHint)),
      summary: parsed.summary || '',
      mode,
      processingMs: Date.now() - startedAt,
      segments,
    });
  } catch (err) {
    console.error('[SnapyFlow /api/transcribe error]', err);
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/translate', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({ error: 'Server API key is not configured.' });
    return;
  }

  try {
    const { segments, targetLanguage } = req.body ?? {};
    if (!Array.isArray(segments) || segments.length === 0) {
      res.status(400).json({ error: 'Provide caption segments to translate.' });
      return;
    }
    const lang = String(targetLanguage || '').trim();
    if (!lang) {
      res.status(400).json({ error: 'Select a target language.' });
      return;
    }

    const extraRule = /hinglish/i.test(lang)
      ? 'Write in natural conversational Hinglish using Roman/English alphabet blended with English terms (NEVER Devanagari).'
      : /tanglish|manglish|banglish|tenglish/i.test(lang)
        ? `Write naturally in ${lang} using clean Roman/English letters only.`
        : `Translate naturally into idiomatic ${lang} suitable for video subtitles.`;

    // Process batches of 80 segments up to 3 in parallel for fast long-video translation
    const batchSize = 80;
    const translatedMap = new Map<string, string>();
    const batches: Array<Array<{ id: string; text: string }>> = [];
    for (let offset = 0; offset < segments.length; offset += batchSize) {
      batches.push(
        segments.slice(offset, offset + batchSize).map((s: SegmentInput, i: number) => ({
          id: String(s.id || `seg-${offset + i}`),
          text: String(s.text || ''),
        })),
      );
    }

    const CONCURRENCY = 3;
    for (let i = 0; i < batches.length; i += CONCURRENCY) {
      const slice = batches.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        slice.map((batch) =>
          withRetry(() =>
            ai.interactions.create({
              model: 'gemini-helium',
              input: [
                extraRule,
                'Keep translations concise to match video pacing, keep proper nouns accurate, and preserve EVERY exact "id" value.',
                'Input segments:',
                JSON.stringify(batch),
              ].join('\n'),
              system_instruction: 'Return valid JSON with translated segments keeping identical IDs.',
              generation_config: { thinking_level: 'minimal' },
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: TRANSLATE_SCHEMA,
              },
              store: false,
            }),
          ),
        ),
      );
      for (const interaction of results) {
        const parsed = safeParseJson<{ segments?: Array<{ id: string; text: string }> }>(interaction.output_text, {});
        for (const item of parsed.segments || []) {
          if (item?.id && item?.text) translatedMap.set(String(item.id), String(item.text).trim());
        }
      }
    }

    const updated = segments.map((seg: SegmentInput, idx: number) => {
      const id = String(seg.id || `seg-${idx}`);
      const newText = translatedMap.get(id) || seg.text;
      return {
        ...seg,
        id,
        text: newText,
        words: buildWordsFromText(newText, Number(seg.start), Number(seg.end)),
      };
    });

    res.json({ language: lang, segments: updated });
  } catch (err) {
    console.error('[SnapyFlow /api/translate error]', err);
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/reformat', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({ error: 'Server API key is not configured.' });
    return;
  }

  try {
    const { segments, preset = 'clean', durationSec } = req.body ?? {};
    if (!Array.isArray(segments) || segments.length === 0) {
      res.status(400).json({ error: 'No captions to polish.' });
      return;
    }

    const instructions: Record<string, string> = {
      reels: 'Split into ultra-punchy 2 to 4 word captions ideal for vertical Reels/TikTok/Shorts. Distribute timestamps proportionally within each original span.',
      single: 'Split into single-word rapid kinetic cues (1 to 2 words max per cue) keeping exact timing coverage.',
      balanced: 'Regroup into balanced 5 to 7 word phrases with crisp punctuation.',
      subtitle: 'Format as classic broadcast subtitles (8 to 12 words max per cue) with crisp sentence punctuation.',
      clean: 'Remove filler words (um, uh, ah, repeated stutters) and tighten punctuation while keeping exact language/script (preserve Hinglish if Hinglish) and timestamps.',
    };

    const modeDesc = instructions[String(preset)] || instructions.clean;
    const safeDuration = Number(durationSec) > 0 ? Number(durationSec) : undefined;

    const batchSize = 90;
    const collected: SegmentInput[] = [];
    const reformatBatches: Array<Array<{ start: number; end: number; text: string; speaker?: string }>> = [];
    for (let offset = 0; offset < segments.length; offset += batchSize) {
      reformatBatches.push(
        segments.slice(offset, offset + batchSize).map((s: SegmentInput) => ({
          start: s.start,
          end: s.end,
          text: s.text,
          speaker: s.speaker,
        })),
      );
    }

    const CONCURRENCY = 3;
    for (let i = 0; i < reformatBatches.length; i += CONCURRENCY) {
      const slice = reformatBatches.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        slice.map((batch) =>
          withRetry(() =>
            ai.interactions.create({
              model: 'gemini-helium',
              input: [
                modeDesc,
                'Return strictly valid JSON with "language" and "segments" (start, end, text, optional speaker).',
                'Never drop real dialogue or alter the original language/script.',
                JSON.stringify(batch),
              ].join('\n'),
              system_instruction: 'Return valid JSON caption segments only.',
              generation_config: { thinking_level: 'minimal' },
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: CAPTION_SCHEMA,
              },
              store: false,
            }),
          ),
        ),
      );
      for (const interaction of results) {
        const parsed = safeParseJson<{ segments?: SegmentInput[] }>(interaction.output_text, {});
        if (Array.isArray(parsed.segments)) collected.push(...parsed.segments);
      }
    }

    const sanitized = sanitizeSegments(collected, safeDuration, 0);

    if (sanitized.length === 0) {
      res.status(422).json({ error: 'Could not reformat captions. Try again.' });
      return;
    }

    res.json({ segments: sanitized });
  } catch (err) {
    console.error('[SnapyFlow /api/reformat error]', err);
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SnapyFlow server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SnapyFlow server:', err);
  process.exit(1);
});
