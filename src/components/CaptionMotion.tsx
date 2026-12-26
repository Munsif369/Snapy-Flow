import { useEffect, useState } from 'react';
import type { CaptionAnimation, CaptionStyle } from '../types/captions';
import { applyTextCase, FONT_FAMILY_CSS, hexToRgba } from '../lib/presets';

/**
 * Lightweight shared clock for auto-animating style gallery tiles
 * using a single requestAnimationFrame loop (zero timer bloat).
 */
let listeners = new Set<(t: number) => void>();
let rafHandle: number | null = null;
let startTs = 0;

function tick(now: number) {
  if (!startTs) startTs = now;
  const elapsed = (now - startTs) / 1000;
  listeners.forEach((fn) => fn(elapsed));
  if (listeners.size > 0) {
    rafHandle = requestAnimationFrame(tick);
  } else {
    rafHandle = null;
  }
}

export function useSharedPreviewClock(active = true): number {
  const [time, setTime] = useState(0);

  useEffect(() => {
    if (!active) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setTime(0.45);
      return;
    }
    const listener = (t: number) => setTime(t);
    listeners.add(listener);
    if (rafHandle === null) {
      rafHandle = requestAnimationFrame(tick);
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && rafHandle !== null) {
        cancelAnimationFrame(rafHandle);
        rafHandle = null;
      }
    };
  }, [active]);

  return time;
}

interface KineticWordProps {
  word: string;
  wordIndex: number;
  animation: CaptionAnimation;
  style: CaptionStyle;
  isActive: boolean;
  isPast: boolean;
  isFuture: boolean;
  /** 0..1 progress within the currently active word */
  wordProgress: number;
  /** Optional unique key suffix to retrigger CSS keyframe on loop restart */
  animKey?: string | number;
  compact?: boolean;
}

export function KineticWord({
  word,
  wordIndex,
  animation,
  style,
  isActive,
  isPast,
  isFuture,
  wordProgress,
  animKey,
  compact = false,
}: KineticWordProps) {
  const display = applyTextCase(word, style.textCase);
  const clamped = Math.max(0, Math.min(1, wordProgress));

  // Typewriter reveals characters progressively synced to word progress
  const isTypewriter = animation === 'typewriter';
  const charCount = isTypewriter
    ? isPast
      ? display.length
      : isActive
        ? Math.max(1, Math.ceil(display.length * Math.min(1, clamped * 1.18)))
        : 0
    : display.length;

  const renderedText = isTypewriter ? display.slice(0, charCount) : display;

  if (isTypewriter && isFuture) {
    return (
      <span className="inline-block opacity-0 select-none" aria-hidden="true">
        {display}
      </span>
    );
  }

  const useGradient =
    isActive && style.useGradientHighlight && Boolean(style.gradientEndColor);
  const isWordBox = isActive && animation === 'word-box';
  const isUnderline = isActive && animation === 'underline';
  const isKaraokeFill = animation === 'karaoke-fill';

  let wordClass = 'inline-block relative';
  if (isActive) {
    if (animation === 'pop') wordClass = 'cap-word-pop relative';
    else if (animation === 'bounce') wordClass = 'cap-word-bounce relative';
    else if (animation === 'blur-in') wordClass = 'cap-word-blur relative';
    else if (animation === 'flip') wordClass = 'cap-word-flip relative';
    else if (animation === 'tilt')
      wordClass = `${wordIndex % 2 === 0 ? 'cap-word-tilt-l' : 'cap-word-tilt-r'} relative`;
    else if (animation === 'word-box') wordClass = 'cap-word-box relative';
  }

  const strokeScale = compact ? 0.25 : 0.45;
  const strokeStyle =
    style.strokeWidth > 0 && !useGradient && !isKaraokeFill
      ? {
          WebkitTextStroke: `${Math.max(0.75, style.strokeWidth * strokeScale)}px ${style.outlineColor}`,
          paintOrder: 'stroke fill' as const,
        }
      : {};

  // For karaoke-fill: base text clipped from left to right with highlight/gradient fill
  const fillPct = isPast ? 100 : isActive ? Math.round(clamped * 100) : 0;
  const fillColorStart = style.highlightColor;
  const fillColorEnd = style.gradientEndColor || style.highlightColor;

  if (isKaraokeFill) {
    return (
      <span className="relative inline-block">
        <span
          style={{
            color: style.dimInactive ? hexToRgba(style.textColor, 0.38) : style.textColor,
            textShadow: style.textShadow && !compact ? '0 2px 6px rgba(0,0,0,0.75)' : 'none',
          }}
        >
          {renderedText}
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden whitespace-nowrap"
          style={{
            width: `${fillPct}%`,
            backgroundImage: style.useGradientHighlight
              ? `linear-gradient(100deg, ${fillColorStart}, ${fillColorEnd})`
              : `linear-gradient(100deg, ${fillColorStart}, ${fillColorStart})`,
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            color: 'transparent',
            transition: 'width 50ms linear',
          }}
        >
          {renderedText}
        </span>
      </span>
    );
  }

  return (
    <span
      key={isActive && animKey !== undefined ? `${animKey}-${wordIndex}` : undefined}
      className={wordClass}
      style={{
        opacity: isFuture && style.dimInactive && !isTypewriter ? 0.38 : 1,
        padding: isWordBox ? '0.04em 0.24em' : undefined,
        borderRadius: isWordBox ? '0.24em' : undefined,
        backgroundColor: isWordBox
          ? style.wordBoxColor || style.highlightColor
          : undefined,
        color: useGradient
          ? 'transparent'
          : isActive
            ? style.highlightColor
            : style.textColor,
        backgroundImage: useGradient
          ? `linear-gradient(110deg, ${style.highlightColor}, ${style.gradientEndColor})`
          : undefined,
        WebkitBackgroundClip: useGradient ? 'text' : undefined,
        backgroundClip: useGradient ? 'text' : undefined,
        textShadow:
          !useGradient && animation === 'glow' && isActive
            ? `0 0 ${compact ? 10 : 16}px ${style.highlightColor}, 0 2px 6px rgba(0,0,0,0.9)`
            : !useGradient && style.textShadow && !isWordBox
              ? `0 ${compact ? 1 : 2}px ${compact ? 4 : 6}px rgba(0,0,0,0.88)`
              : 'none',
        transition: 'opacity 140ms ease, color 110ms ease',
        ...strokeStyle,
      }}
    >
      {renderedText}
      {isTypewriter && isActive && (
        <span
          aria-hidden="true"
          className="cap-typewriter-cursor"
          style={{ backgroundColor: style.highlightColor }}
        />
      )}
      {isUnderline && (
        <span
          aria-hidden="true"
          className="cap-underline-bar"
          style={{ backgroundColor: style.wordBoxColor || style.highlightColor }}
        />
      )}
    </span>
  );
}

interface LivePresetTilePreviewProps {
  sampleText: string;
  style: CaptionStyle;
  clock: number;
  offsetSec?: number;
  singleLine?: boolean;
}

export function LivePresetTilePreview({
  sampleText,
  style,
  clock,
  offsetSec = 0,
  singleLine = false,
}: LivePresetTilePreviewProps) {
  const words = sampleText.trim().split(/\s+/).filter(Boolean);
  const wordDur = style.animation === 'typewriter' ? 0.62 : 0.48;
  const holdDur = 0.55;
  const cycleDur = words.length * wordDur + holdDur;
  const localT = (clock + offsetSec) % cycleDur;
  const loopIdx = Math.floor((clock + offsetSec) / cycleDur);

  const rawIdx = Math.floor(localT / wordDur);
  const activeIdx = rawIdx < words.length ? rawIdx : words.length - 1;
  const wordProgress = rawIdx < words.length ? (localT - rawIdx * wordDur) / wordDur : 1;

  const isCueSlide = style.animation === 'slide';

  return (
    <div
      className="relative flex min-h-[54px] w-full items-center justify-center overflow-hidden rounded-xl px-2 py-2"
      style={{
        background:
          style.presetId === 'bubble-white'
            ? 'linear-gradient(135deg, #1E2433 0%, #2C354A 100%)'
            : 'linear-gradient(145deg, #10131C 0%, #1C2030 100%)',
      }}
    >
      <div
        key={isCueSlide ? `slide-${loopIdx}` : 'static'}
        className={`flex items-center justify-center gap-x-1 gap-y-0.5 text-center leading-tight ${
          singleLine ? 'flex-nowrap whitespace-nowrap' : 'flex-wrap max-w-[92%]'
        } ${
          isCueSlide ? 'cap-animate-slide' : ''
        }`}
        style={{
          fontFamily: FONT_FAMILY_CSS[style.fontFamily],
          fontSize: singleLine
            ? style.fontFamily === 'anton'
              ? '12px'
              : '11px'
            : style.fontFamily === 'anton'
              ? '14px'
              : style.fontFamily === 'mono'
                ? '11px'
                : '12px',
          fontWeight:
            style.fontFamily === 'anton'
              ? 400
              : style.fontFamily === 'bricolage' || style.fontFamily === 'poppins'
                ? 800
                : 700,
          letterSpacing: `${style.letterSpacing}em`,
          backgroundColor: style.showBackground
            ? hexToRgba(style.backgroundColor, style.bgOpacity)
            : 'transparent',
          padding: style.showBackground ? (singleLine ? '3px 7px' : '4px 8px') : '0px',
          borderRadius: style.showBackground ? `${Math.min(10, style.bgRadius)}px` : '0px',
        }}
      >
        {words.map((w, idx) => (
          <KineticWord
            key={`${w}-${idx}`}
            word={w}
            wordIndex={idx}
            animation={style.animation}
            style={style}
            isActive={style.highlightActiveWord && idx === activeIdx}
            isPast={idx < activeIdx}
            isFuture={idx > activeIdx}
            wordProgress={idx === activeIdx ? wordProgress : idx < activeIdx ? 1 : 0}
            animKey={`${loopIdx}-${activeIdx}`}
            compact
          />
        ))}
      </div>
    </div>
  );
}

interface LiveAnimationChipPreviewProps {
  animation: CaptionAnimation;
  sampleWords: string[];
  accentColor: string;
  isSelected: boolean;
  clock: number;
  offsetSec?: number;
}

export function LiveAnimationChipPreview({
  animation,
  sampleWords,
  accentColor,
  isSelected,
  clock,
  offsetSec = 0,
}: LiveAnimationChipPreviewProps) {
  const wordDur = animation === 'typewriter' ? 0.65 : 0.52;
  const cycleDur = sampleWords.length * wordDur + 0.4;
  const localT = (clock + offsetSec) % cycleDur;
  const loopIdx = Math.floor((clock + offsetSec) / cycleDur);
  const rawIdx = Math.floor(localT / wordDur);
  const activeIdx = rawIdx < sampleWords.length ? rawIdx : sampleWords.length - 1;
  const wordProgress = rawIdx < sampleWords.length ? (localT - rawIdx * wordDur) / wordDur : 1;

  const chipStyle: CaptionStyle = {
    presetId: 'chip',
    category: 'trending',
    fontFamily: 'poppins',
    fontSize: 12,
    positionY: 50,
    textCase: 'upper',
    textColor: isSelected ? 'rgba(255,255,255,0.78)' : '#F8FAFC',
    highlightColor: animation === 'word-box' ? '#FFFFFF' : isSelected ? '#FFFFFF' : accentColor,
    gradientEndColor: '#22D3EE',
    useGradientHighlight: animation === 'karaoke-fill',
    wordBoxColor: isSelected ? 'rgba(255,255,255,0.22)' : '#7C3AED',
    backgroundColor: '#000000',
    bgOpacity: 0,
    bgRadius: 8,
    showBackground: false,
    highlightActiveWord: animation !== 'none',
    dimInactive: animation === 'blur-in' || animation === 'karaoke-fill',
    textShadow: false,
    strokeWidth: 0,
    outlineColor: '#000000',
    letterSpacing: 0.02,
    lineHeight: 1.15,
    maxWidthPct: 100,
    animation,
  };

  return (
    <div
      key={animation === 'slide' ? `chip-slide-${loopIdx}` : undefined}
      className={`flex h-9 w-full items-center justify-center gap-1 overflow-hidden rounded-lg px-1.5 font-poppins text-[11px] font-extrabold tracking-wide ${
        isSelected ? 'bg-black/20' : 'bg-[#12151F]'
      } ${animation === 'slide' ? 'cap-animate-slide' : ''}`}
    >
      {sampleWords.map((w, idx) => (
        <KineticWord
          key={`${w}-${idx}`}
          word={w}
          wordIndex={idx}
          animation={animation}
          style={chipStyle}
          isActive={animation !== 'none' && idx === activeIdx}
          isPast={idx < activeIdx}
          isFuture={idx > activeIdx}
          wordProgress={idx === activeIdx ? wordProgress : idx < activeIdx ? 1 : 0}
          animKey={`c-${loopIdx}-${activeIdx}`}
          compact
        />
      ))}
    </div>
  );
}
