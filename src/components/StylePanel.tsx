import { useEffect, useMemo, useState } from 'react';
import { Bookmark, BookmarkPlus, Check, Clock, Trash2, X } from 'lucide-react';
import type { CaptionLineMode, CaptionStyle } from '../types/captions';
import { CAPTION_PRESETS } from '../lib/presets';
import {
  clearStyleHistory,
  loadSavedStyles,
  loadStyleHistory,
  pushStyleToHistory,
  removeSavedStyle,
  saveStyleToLibrary,
  type SavedCaptionStyle,
} from '../lib/storage';
import { LivePresetTilePreview, useSharedPreviewClock } from './CaptionMotion';

interface StylePanelProps {
  style: CaptionStyle;
  onChange: (next: CaptionStyle) => void;
}

type StyleFilterTab = 'saved' | 'history' | 'all' | 'uniline' | 'multiline';

function getPresetName(style: CaptionStyle): string {
  const match = CAPTION_PRESETS.find((p) => p.id === style.presetId);
  return match ? match.name : 'Custom Style';
}

export function StylePanel({ style, onChange }: StylePanelProps) {
  const [filterTab, setFilterTab] = useState<StyleFilterTab>('all');
  const [savedItems, setSavedItems] = useState<SavedCaptionStyle[]>(() => loadSavedStyles());
  const [historyItems, setHistoryItems] = useState<SavedCaptionStyle[]>(() => loadStyleHistory());
  const [justSaved, setJustSaved] = useState(false);

  const clock = useSharedPreviewClock(true);

  useEffect(() => {
    setSavedItems(loadSavedStyles());
    setHistoryItems(loadStyleHistory());
  }, []);

  const currentLineMode: CaptionLineMode = style.lineMode || 'multiline';

  const applyStyle = (nextStyle: CaptionStyle, label: string, forcedLineMode?: CaptionLineMode) => {
    const finalStyle: CaptionStyle = {
      ...nextStyle,
      lineMode: forcedLineMode ?? nextStyle.lineMode ?? currentLineMode,
    };
    onChange(finalStyle);
    const updatedHistory = pushStyleToHistory(finalStyle, label);
    setHistoryItems(updatedHistory);
  };

  const handleSaveCurrent = () => {
    const label = `${getPresetName(style)}${currentLineMode === 'uniline' ? ' · 1L' : ''}`;
    const updated = saveStyleToLibrary(style, label);
    setSavedItems(updated);
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 1400);
  };

  const handleRemoveSaved = (id: string) => {
    setSavedItems(removeSavedStyle(id));
  };

  const handleClearHistory = () => {
    clearStyleHistory();
    setHistoryItems([]);
  };

  const displayPresets = useMemo(() => {
    if (filterTab === 'uniline') {
      return CAPTION_PRESETS.map((p) => ({
        ...p,
        previewSingleLine: true,
        appliedLineMode: 'uniline' as CaptionLineMode,
      }));
    }
    if (filterTab === 'multiline') {
      return CAPTION_PRESETS.map((p) => ({
        ...p,
        previewSingleLine: false,
        appliedLineMode: 'multiline' as CaptionLineMode,
      }));
    }
    return CAPTION_PRESETS.map((p) => ({
      ...p,
      previewSingleLine: p.style.lineMode === 'uniline',
      appliedLineMode: undefined as CaptionLineMode | undefined,
    }));
  }, [filterTab]);

  return (
    <div className="space-y-2.5">
      {/* Compact bar: icon-only Saved & History | All, Uniline, Multiline | icon-only +Save */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        <button
          type="button"
          onClick={() => setFilterTab('saved')}
          aria-label="Saved styles"
          title="Saved styles"
          className={`relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-all cursor-pointer border ${
            filterTab === 'saved'
              ? 'snapy-gradient-btn border-transparent'
              : 'border-[var(--border-divider)] bg-[var(--surface-alt)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
          }`}
        >
          <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setFilterTab('history')}
          aria-label="Style history"
          title="Style history"
          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-all cursor-pointer border ${
            filterTab === 'history'
              ? 'snapy-gradient-btn border-transparent'
              : 'border-[var(--border-divider)] bg-[var(--surface-alt)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
          }`}
        >
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-[var(--border-divider)]" />

        {(
          [
            { id: 'all', label: 'All' },
            { id: 'uniline', label: 'Uniline' },
            { id: 'multiline', label: 'Multiline' },
          ] as Array<{ id: StyleFilterTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterTab(tab.id)}
            className={`inline-flex h-7 shrink-0 items-center rounded-full px-2.5 text-[11px] font-semibold whitespace-nowrap transition-all cursor-pointer border ${
              filterTab === tab.id
                ? 'snapy-gradient-btn border-transparent'
                : 'border-[var(--border-divider)] bg-[var(--surface-alt)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
            }`}
          >
            {tab.label}
          </button>
        ))}

        {/* Icon-only Save Current Style */}
        <button
          type="button"
          onClick={handleSaveCurrent}
          aria-label="Save current style"
          title={justSaved ? 'Saved!' : 'Save current style'}
          className="ml-auto inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--accent-pill-border)] bg-[var(--accent-pill-bg)] text-[var(--accent-pill-fg)] cursor-pointer"
        >
          {justSaved ? <Check className="h-3.5 w-3.5" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* SAVED Tab */}
      {filterTab === 'saved' && (
        savedItems.length === 0 ? (
          <div className="neo-inset flex flex-col items-center justify-center rounded-2xl px-4 py-6 text-center">
            <Bookmark className="h-5 w-5 text-[#7C3AED]" />
            <p className="mt-2 text-xs font-semibold text-[var(--fg)]">No saved styles yet</p>
            <button
              type="button"
              onClick={handleSaveCurrent}
              className="snapy-gradient-btn mt-3 inline-flex h-8 items-center gap-1.5 rounded-xl px-3.5 text-[11px] font-semibold cursor-pointer"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              Save Current
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {savedItems.map((item, i) => {
              const active =
                style.presetId === item.style.presetId &&
                (style.lineMode || 'multiline') === (item.style.lineMode || 'multiline');
              return (
                <div
                  key={item.id}
                  className={`relative flex flex-col rounded-2xl p-1.5 transition-all ${
                    active ? 'bg-[var(--accent-pill-bg)] ring-2 ring-[#7C3AED]' : 'neo-card-sm'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => applyStyle(item.style, item.name, item.style.lineMode)}
                    className="flex w-full flex-col items-start text-left cursor-pointer"
                  >
                    <LivePresetTilePreview
                      sampleText={
                        item.style.lineMode === 'uniline' ? 'ONE LINE FLOW' : 'MAKE IT FLOW'
                      }
                      style={item.style}
                      clock={clock}
                      offsetSec={i * 0.23}
                      singleLine={item.style.lineMode === 'uniline'}
                    />
                    <span className="mt-1.5 max-w-full truncate px-0.5 text-[11px] font-semibold text-[var(--fg)]">
                      {item.name}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveSaved(item.id)}
                    aria-label={`Remove saved style ${item.name}`}
                    className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-black/65 text-white hover:bg-red-500 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* HISTORY Tab */}
      {filterTab === 'history' && (
        historyItems.length === 0 ? (
          <div className="neo-inset flex flex-col items-center justify-center rounded-2xl px-4 py-6 text-center">
            <Clock className="h-5 w-5 text-[var(--fg-subtle)]" />
            <p className="mt-2 text-xs font-semibold text-[var(--fg)]">No history yet</p>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleClearHistory}
                className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[var(--fg-muted)] hover:text-red-500 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                Clear
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {historyItems.map((item, i) => {
                const active =
                  style.presetId === item.style.presetId &&
                  (style.lineMode || 'multiline') === (item.style.lineMode || 'multiline');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => applyStyle(item.style, item.name, item.style.lineMode)}
                    className={`flex flex-col items-start rounded-2xl p-1.5 text-left transition-all cursor-pointer ${
                      active ? 'bg-[var(--accent-pill-bg)] ring-2 ring-[#7C3AED]' : 'neo-card-sm'
                    }`}
                  >
                    <LivePresetTilePreview
                      sampleText={
                        item.style.lineMode === 'uniline' ? 'ONE LINE FLOW' : 'MAKE IT FLOW'
                      }
                      style={item.style}
                      clock={clock}
                      offsetSec={i * 0.21}
                      singleLine={item.style.lineMode === 'uniline'}
                    />
                    <div className="mt-1.5 flex w-full items-center justify-between gap-1 px-0.5">
                      <span className="truncate text-[11px] font-semibold text-[var(--fg)]">
                        {item.name}
                      </span>
                      <span className="shrink-0 text-[9px] font-medium uppercase text-[var(--fg-subtle)]">
                        {item.style.lineMode === 'uniline' ? '1L' : '2L'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )
      )}

      {/* ALL / UNILINE / MULTILINE Presets Grid */}
      {(filterTab === 'all' || filterTab === 'uniline' || filterTab === 'multiline') && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {displayPresets.map((preset, i) => {
            const active =
              style.presetId === preset.id &&
              (filterTab === 'all' ||
                (style.lineMode || 'multiline') === preset.appliedLineMode);
            const tileStyle: CaptionStyle = {
              ...preset.style,
              lineMode: preset.appliedLineMode ?? preset.style.lineMode,
            };
            const sample = preset.previewSingleLine
              ? preset.sampleText.split(/\s+/).slice(0, 2).join(' ')
              : preset.sampleText;

            return (
              <button
                key={`${filterTab}-${preset.id}`}
                type="button"
                onClick={() =>
                  applyStyle(
                    tileStyle,
                    `${preset.name}${preset.appliedLineMode === 'uniline' ? ' · 1L' : ''}`,
                    preset.appliedLineMode,
                  )
                }
                className={`flex flex-col items-start rounded-2xl p-1.5 text-left transition-all cursor-pointer ${
                  active ? 'bg-[var(--accent-pill-bg)] ring-2 ring-[#7C3AED] shadow-sm' : 'neo-card-sm'
                }`}
              >
                <LivePresetTilePreview
                  sampleText={sample}
                  style={tileStyle}
                  clock={clock}
                  offsetSec={i * 0.25}
                  singleLine={preset.previewSingleLine}
                />
                <div className="mt-1.5 flex w-full items-center justify-between gap-1 px-0.5">
                  <span className="truncate text-[11px] font-semibold text-[var(--fg)]">
                    {preset.name}
                  </span>
                  <span className="shrink-0 text-[9px] font-medium uppercase tracking-wide text-[var(--fg-subtle)]">
                    {preset.previewSingleLine ? '1 line' : 'Multi'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
