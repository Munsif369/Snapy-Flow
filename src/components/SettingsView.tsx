import { Moon, Sun } from 'lucide-react';
import type { AppSettings, ScriptMode } from '../types/captions';
import { CAPTION_PRESETS, LANGUAGE_GROUPS, SCRIPT_MODE_OPTIONS } from '../lib/presets';

interface SettingsViewProps {
  settings: AppSettings;
  projectCount?: number;
  savedCount?: number;
  onChangeSettings: (next: AppSettings) => void;
  onClearAllProjects?: () => void;
}

export function SettingsView({
  settings,
  onChangeSettings,
}: SettingsViewProps) {
  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onChangeSettings({ ...settings, [key]: value });
  };

  return (
    <div className="animate-panel-in mx-auto w-full max-w-[720px] space-y-5 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--fg)]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          Theme and default caption preferences.
        </p>
      </div>

      {/* Appearance: Dark / Light Mode */}
      <section className="neo-card rounded-2xl p-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--fg)]">Appearance</h2>
            <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
              Switch between light and dark mode.
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Theme mode"
            className="neo-inset grid grid-cols-2 gap-1.5 rounded-xl p-1.5"
          >
            <button
              type="button"
              role="radio"
              aria-checked={settings.theme === 'dark'}
              onClick={() => update('theme', 'dark')}
              className={`flex min-h-[38px] items-center justify-center gap-2 rounded-lg px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                settings.theme === 'dark'
                  ? 'snapy-gradient-btn'
                  : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
              }`}
            >
              <Moon className="h-4 w-4" aria-hidden="true" />
              Dark
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={settings.theme === 'light'}
              onClick={() => update('theme', 'light')}
              className={`flex min-h-[38px] items-center justify-center gap-2 rounded-lg px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                settings.theme === 'light'
                  ? 'snapy-gradient-btn'
                  : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
              }`}
            >
              <Sun className="h-4 w-4" aria-hidden="true" />
              Light
            </button>
          </div>
        </div>
      </section>

      {/* Simple Caption Defaults */}
      <section className="neo-card rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[var(--fg)]">Caption Defaults</h2>
          <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
            Applied automatically to new videos.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="pref-lang" className="mb-1.5 block text-xs font-medium text-[var(--fg-muted)]">
              Default language
            </label>
            <select
              id="pref-lang"
              value={settings.defaultLanguage}
              onChange={(e) => {
                const val = e.target.value;
                const script: ScriptMode =
                  val === 'Hinglish'
                    ? 'hinglish'
                    : val === 'Tanglish'
                      ? 'tanglish'
                      : val === 'Manglish'
                        ? 'manglish'
                        : val === 'Tenglish'
                          ? 'tenglish'
                          : val === 'Banglish'
                            ? 'banglish'
                            : settings.defaultScriptMode;
                onChangeSettings({ ...settings, defaultLanguage: val, defaultScriptMode: script });
              }}
              className="neo-inset-sm h-10 w-full rounded-xl px-3 text-xs font-medium text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
            >
              {LANGUAGE_GROUPS.map((grp) => (
                <optgroup key={grp.group} label={grp.group}>
                  {grp.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="pref-script" className="mb-1.5 block text-xs font-medium text-[var(--fg-muted)]">
              Default script
            </label>
            <select
              id="pref-script"
              value={settings.defaultScriptMode}
              onChange={(e) => update('defaultScriptMode', e.target.value as ScriptMode)}
              className="neo-inset-sm h-10 w-full rounded-xl px-3 text-xs font-medium text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
            >
              {SCRIPT_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="pref-style" className="mb-1.5 block text-xs font-medium text-[var(--fg-muted)]">
              Default style
            </label>
            <select
              id="pref-style"
              value={settings.defaultPresetId}
              onChange={(e) => update('defaultPresetId', e.target.value)}
              className="neo-inset-sm h-10 w-full rounded-xl px-3 text-xs font-medium text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
            >
              {CAPTION_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>
    </div>
  );
}
