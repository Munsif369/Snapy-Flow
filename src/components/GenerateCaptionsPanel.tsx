import { ArrowRight, Loader2 } from 'lucide-react';
import type { ScriptMode, TranscriptionMode } from '../types/captions';
import { LANGUAGE_GROUPS, SCRIPT_MODE_OPTIONS } from '../lib/presets';

interface GenerateCaptionsPanelProps {
  mode?: TranscriptionMode;
  languageHint: string;
  scriptMode: ScriptMode;
  maxWordsPerCue?: number;
  includeSpeakers?: boolean;
  isProcessing: boolean;
  processingLabel: string;
  processingDetail?: string;
  processingPct: number;
  hasMedia: boolean;
  onChangeMode?: (m: TranscriptionMode) => void;
  onChangeLanguage: (lang: string) => void;
  onChangeScriptMode: (s: ScriptMode) => void;
  onChangeMaxWords?: (n: number) => void;
  onChangeIncludeSpeakers?: (v: boolean) => void;
  onGenerate: () => void;
  hideSubmitButton?: boolean;
}

const QUICK_LANGS: Array<{ label: string; lang: string; script: ScriptMode }> = [
  { label: 'Auto', lang: 'auto', script: 'native' },
  { label: 'Hinglish', lang: 'Hinglish', script: 'hinglish' },
  { label: 'English', lang: 'English', script: 'native' },
  { label: 'Hindi', lang: 'Hindi', script: 'native' },
  { label: 'Tanglish', lang: 'Tanglish', script: 'tanglish' },
];

export function GenerateCaptionsPanel({
  languageHint,
  scriptMode,
  isProcessing,
  processingLabel,
  processingDetail,
  processingPct,
  hasMedia,
  onChangeLanguage,
  onChangeScriptMode,
  onGenerate,
  hideSubmitButton = false,
}: GenerateCaptionsPanelProps) {
  if (isProcessing && !hideSubmitButton) {
    return (
      <div className="flex flex-col items-center justify-center py-5 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#7C3AED]" aria-hidden="true" />
        <p className="mt-2.5 font-display text-sm font-semibold text-[var(--fg)]">
          {processingLabel}
        </p>
        {processingDetail && (
          <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">{processingDetail}</p>
        )}
        <div className="neo-inset-sm mt-3 h-2 w-full max-w-xs overflow-hidden rounded-full">
          <div
            className="snapy-gradient-fill h-full rounded-full transition-all duration-200"
            style={{ width: `${Math.max(10, processingPct)}%` }}
          />
        </div>
        <p className="mt-1.5 font-mono text-[11px] tabular-nums text-[var(--fg-subtle)]">
          {processingPct}%
        </p>
      </div>
    );
  }

  return (
    <div className={`space-y-3 transition-opacity ${isProcessing ? 'pointer-events-none opacity-55' : ''}`}>
      {/* One-tap quick language chips */}
      <div className="flex gap-1.5 overflow-x-auto pb-0.5">
        {QUICK_LANGS.map((q) => {
          const active = languageHint === q.lang && (q.lang !== 'auto' || scriptMode === 'native');
          return (
            <button
              key={q.label}
              type="button"
              onClick={() => {
                onChangeLanguage(q.lang);
                onChangeScriptMode(q.script);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                active ? 'snapy-gradient-btn' : 'neo-btn text-[var(--fg-muted)]'
              }`}
            >
              {q.label}
            </button>
          );
        })}
      </div>

      {/* Language & Script Selectors */}
      <div className="grid grid-cols-2 gap-2.5">
        <select
          id="gen-lang"
          aria-label="Language"
          value={languageHint}
          onChange={(e) => {
            const val = e.target.value;
            onChangeLanguage(val);
            if (val === 'Hinglish') onChangeScriptMode('hinglish');
            else if (val === 'Tanglish') onChangeScriptMode('tanglish');
            else if (val === 'Manglish') onChangeScriptMode('manglish');
            else if (val === 'Tenglish') onChangeScriptMode('tenglish');
            else if (val === 'Banglish') onChangeScriptMode('banglish');
          }}
          className="neo-inset-sm h-9 w-full rounded-xl px-2.5 text-xs font-medium text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
        >
          {LANGUAGE_GROUPS.map((grp) => (
            <optgroup key={grp.group} label={grp.group}>
              {grp.options.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>

        <select
          id="gen-script"
          aria-label="Script style"
          value={scriptMode}
          onChange={(e) => onChangeScriptMode(e.target.value as ScriptMode)}
          className="neo-inset-sm h-9 w-full rounded-xl px-2.5 text-xs font-medium text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
        >
          {SCRIPT_MODE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {!hideSubmitButton && (
        <button
          type="button"
          disabled={!hasMedia}
          onClick={onGenerate}
          className="snapy-gradient-btn flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl px-6 text-xs font-semibold disabled:opacity-45 cursor-pointer"
        >
          Generate Captions
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
