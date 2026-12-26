import { useEffect, useState } from 'react';
import { ArrowRight, Eraser, Wand2, Subtitles } from 'lucide-react';

const PREVIEW_FRAME_URL = '/src/assets/images/snapyflow_creator_frame_1798194319848.jpg';

const CAPTION_WORDS = [
  { label: 'English', words: ['CAPTIONS', 'SNAP', 'TO', 'EVERY', 'BEAT'] },
  { label: 'Hinglish', words: ['YAAR', 'YE', 'APP', 'BAHUT', 'FAST', 'HAI'] },
];

interface HomeShowcaseProps {
  onOpenEnhancer: () => void;
  onOpenCaptions: () => void;
  onOpenWatermark: () => void;
}

export function HomeShowcase({ onOpenEnhancer, onOpenCaptions, onOpenWatermark }: HomeShowcaseProps) {
  const [step, setStep] = useState(0);
  const [splitPct, setSplitPct] = useState(50);
  const [wmClean, setWmClean] = useState(true);
  const [imgFailed, setImgFailed] = useState(false);

  // Auto-animate caption demo word-by-word
  useEffect(() => {
    const total = CAPTION_WORDS[0].words.length + CAPTION_WORDS[1].words.length;
    const id = window.setInterval(() => {
      setStep((prev) => (prev + 1) % total);
    }, 520);
    return () => window.clearInterval(id);
  }, []);

  // Gentle auto-toggle watermark removal demo
  useEffect(() => {
    const id = window.setInterval(() => {
      setWmClean((prev) => !prev);
    }, 1800);
    return () => window.clearInterval(id);
  }, []);

  // Gentle auto-gliding Before / After enhancer split preview
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      setSplitPct(50 + Math.sin(t * 1.1) * 32);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const cycle = step < CAPTION_WORDS[0].words.length ? CAPTION_WORDS[0] : CAPTION_WORDS[1];
  const activeIdx =
    step < CAPTION_WORDS[0].words.length
      ? step
      : step - CAPTION_WORDS[0].words.length;

  return (
    <div className="animate-panel-in mx-auto flex w-full max-w-[1160px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
      <div>
        <p className="text-sm font-medium text-[var(--fg-muted)]">Welcome back</p>
        <h1 className="mt-1 font-display text-[clamp(1.9rem,4vw,2.75rem)] font-bold leading-[1.08] tracking-tight text-[var(--fg)]">
          Enhance, caption &amp; <span className="brand-gradient-text">clean fast.</span>
        </h1>
      </div>

      {/* 3 Focused Real Tools */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {/* Card 1: Video & Image Enhancer */}
        <button
          type="button"
          onClick={onOpenEnhancer}
          className="neo-card group flex flex-col overflow-hidden rounded-3xl p-3 text-left transition-transform hover:-translate-y-0.5 cursor-pointer"
        >
          <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-[#0F121B]">
            {!imgFailed && (
              <>
                <img
                  src={PREVIEW_FRAME_URL}
                  alt="Enhanced HD preview"
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover object-center"
                  style={{ filter: 'brightness(1.09) contrast(1.22) saturate(1.28)' }}
                />
                <img
                  src={PREVIEW_FRAME_URL}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
                  style={{
                    filter: 'brightness(0.84) contrast(0.88) saturate(0.76) blur(0.6px)',
                    clipPath: `inset(0 ${100 - splitPct}% 0 0)`,
                  }}
                />
              </>
            )}

            <div
              className="pointer-events-none absolute inset-y-0 w-[2px] bg-white shadow-[0_0_8px_rgba(0,0,0,0.6)]"
              style={{ left: `${splitPct}%` }}
              aria-hidden="true"
            />
            <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-md bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
              Before
            </span>
            <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-md bg-[#7C3AED]/85 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
              HD Enhanced
            </span>
          </div>

          <div className="flex flex-1 flex-col justify-between gap-4 px-2 pb-2 pt-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-pill-bg)] text-[#7C3AED]">
                <Wand2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--fg)]">
                  Video &amp; Image Enhancer
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--fg-muted)]">
                  Sharpen, brighten low light, compare Before/After live, and export HD.
                </p>
              </div>
            </div>

            <span className="snapy-gradient-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold">
              Enhance Media
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </span>
          </div>
        </button>

        {/* Card 2: AI Caption Generator */}
        <button
          type="button"
          onClick={onOpenCaptions}
          className="neo-card group flex flex-col overflow-hidden rounded-3xl p-3 text-left transition-transform hover:-translate-y-0.5 cursor-pointer"
        >
          <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-[#0F121B]">
            {!imgFailed && (
              <img
                src={PREVIEW_FRAME_URL}
                alt="Live animated caption preview"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover object-center"
              />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

            <div className="pointer-events-none absolute inset-x-0 bottom-5 flex flex-col items-center px-4 text-center">
              <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 font-display text-lg font-extrabold tracking-tight sm:text-xl">
                {cycle.words.map((word, idx) => {
                  const isActive = idx === activeIdx;
                  return (
                    <span
                      key={`${cycle.label}-${word}-${idx}`}
                      className={`inline-block transition-transform duration-150 ${
                        isActive ? 'brand-gradient-text scale-110' : 'text-white'
                      }`}
                      style={!isActive ? { textShadow: '0 2px 10px rgba(0,0,0,0.85)' } : undefined}
                    >
                      {word}
                    </span>
                  );
                })}
              </div>
              <span className="mt-1.5 font-mono text-[10px] text-white/80">
                {cycle.label} · Auto-synced
              </span>
            </div>
          </div>

          <div className="flex flex-1 flex-col justify-between gap-4 px-2 pb-2 pt-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-pill-bg)] text-[#06B6D4]">
                <Subtitles className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--fg)]">
                  Caption Generator
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--fg-muted)]">
                  Fast synced captions in 55+ languages &amp; Hinglish with trending styles.
                </p>
              </div>
            </div>

            <span className="snapy-gradient-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold">
              Generate Captions
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </span>
          </div>
        </button>

        {/* Card 3: Watermark Remover */}
        <button
          type="button"
          onClick={onOpenWatermark}
          className="neo-card group flex flex-col overflow-hidden rounded-3xl p-3 text-left transition-transform hover:-translate-y-0.5 cursor-pointer"
        >
          <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-[#0F121B]">
            {!imgFailed && (
              <img
                src={PREVIEW_FRAME_URL}
                alt="Watermark removal preview"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover object-center"
              />
            )}
            <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-md bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
              {wmClean ? 'Clean' : 'With Logo'}
            </span>
            <div
              className={`pointer-events-none absolute bottom-3 right-3 rounded-md px-2.5 py-1 text-[10px] font-bold tracking-wide transition-all duration-500 ${
                wmClean
                  ? 'border border-dashed border-[#A78BFA] bg-transparent text-transparent backdrop-blur-md'
                  : 'bg-black/45 text-white/90'
              }`}
              aria-hidden="true"
            >
              @WATERMARK
            </div>
          </div>

          <div className="flex flex-1 flex-col justify-between gap-4 px-2 pb-2 pt-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-pill-bg)] text-[#EC4899]">
                <Eraser className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--fg)]">
                  Watermark Remover
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--fg-muted)]">
                  Paint over any logo or text with a circular brush for crisp, real pixel removal.
                </p>
              </div>
            </div>

            <span className="snapy-gradient-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold">
              Remove Watermark
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </span>
          </div>
        </button>
      </div>
    </div>
  );
}
