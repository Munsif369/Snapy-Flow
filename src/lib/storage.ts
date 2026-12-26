import type { AppSettings, CaptionProject, CaptionStyle } from '../types/captions';

const STORAGE_KEY = 'snapyflow_projects_v1';
const SETTINGS_KEY = 'snapyflow_settings_v1';
const SAVED_STYLES_KEY = 'snapyflow_saved_styles_v1';
const STYLE_HISTORY_KEY = 'snapyflow_style_history_v1';
const MAX_PROJECTS = 40;
const MAX_SAVED_STYLES = 30;
const MAX_STYLE_HISTORY = 16;

export interface SavedCaptionStyle {
  id: string;
  name: string;
  style: CaptionStyle;
  timestamp: string;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'light',
  defaultMode: 'fast',
  defaultLanguage: 'auto',
  defaultScriptMode: 'native',
  defaultMaxWords: 4,
  defaultIncludeSpeakers: false,
  defaultPresetId: 'snapyflow',
};

export function loadSavedProjects(): CaptionProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as CaptionProject[];
  } catch {
    return [];
  }
}

export function saveProject(project: CaptionProject): CaptionProject[] {
  const existing = loadSavedProjects().filter((p) => p.id !== project.id);
  const next = [{ ...project, updatedAt: new Date().toISOString() }, ...existing].slice(0, MAX_PROJECTS);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    const slim = next.map((p) => ({ ...p, waveform: undefined }));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
    } catch {
      // Ignore quota errors gracefully
    }
  }
  return next;
}

export function toggleProjectSaved(id: string): CaptionProject[] {
  const list = loadSavedProjects().map((p) =>
    p.id === id ? { ...p, isSaved: !p.isSaved, updatedAt: new Date().toISOString() } : p,
  );
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage errors
  }
  return list;
}

export function deleteProject(id: string): CaptionProject[] {
  const next = loadSavedProjects().filter((p) => p.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function clearAllProjects(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_APP_SETTINGS,
      ...parsed,
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export function saveAppSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

function styleSignature(style: CaptionStyle): string {
  return [
    style.presetId,
    style.lineMode || 'multiline',
    style.fontFamily,
    style.animation,
    style.textColor,
    style.highlightColor,
    style.showBackground ? 'bg1' : 'bg0',
    style.textCase,
  ].join('|');
}

export function loadSavedStyles(): SavedCaptionStyle[] {
  try {
    const raw = localStorage.getItem(SAVED_STYLES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedCaptionStyle[]) : [];
  } catch {
    return [];
  }
}

export function saveStyleToLibrary(style: CaptionStyle, name: string): SavedCaptionStyle[] {
  const sig = styleSignature(style);
  const existing = loadSavedStyles().filter((item) => styleSignature(item.style) !== sig);
  const entry: SavedCaptionStyle = {
    id: `saved-${Date.now()}`,
    name: name.trim() || 'Custom Style',
    style: { ...style },
    timestamp: new Date().toISOString(),
  };
  const next = [entry, ...existing].slice(0, MAX_SAVED_STYLES);
  try {
    localStorage.setItem(SAVED_STYLES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function removeSavedStyle(id: string): SavedCaptionStyle[] {
  const next = loadSavedStyles().filter((item) => item.id !== id);
  try {
    localStorage.setItem(SAVED_STYLES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function loadStyleHistory(): SavedCaptionStyle[] {
  try {
    const raw = localStorage.getItem(STYLE_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedCaptionStyle[]) : [];
  } catch {
    return [];
  }
}

export function pushStyleToHistory(style: CaptionStyle, name: string): SavedCaptionStyle[] {
  const sig = styleSignature(style);
  const existing = loadStyleHistory().filter((item) => styleSignature(item.style) !== sig);
  const entry: SavedCaptionStyle = {
    id: `hist-${Date.now()}`,
    name: name.trim() || 'Style',
    style: { ...style },
    timestamp: new Date().toISOString(),
  };
  const next = [entry, ...existing].slice(0, MAX_STYLE_HISTORY);
  try {
    localStorage.setItem(STYLE_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function clearStyleHistory(): void {
  try {
    localStorage.removeItem(STYLE_HISTORY_KEY);
  } catch {
    // Ignore storage errors
  }
}
