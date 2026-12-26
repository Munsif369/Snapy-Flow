import type { CaptionProject } from '../types/captions';
import { loadSavedProjects } from './storage';

const DB_NAME = 'snapyflow_vault_v1';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_MEDIA = 'media';
const STORE_META = 'meta';

const ACTIVE_KEY = 'active_project_id';
const MIGRATED_KEY = 'migrated_localstorage_v1';

interface StoredMediaRecord {
  id: string;
  blob: Blob;
  fileName: string;
  mimeType: string;
  updatedAt: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openVault(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Could not open device storage vault'));
    };
  });
  return dbPromise;
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Storage transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
  });
}

function reqResult<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Storage request failed'));
  });
}

export async function saveProjectToVault(project: CaptionProject): Promise<CaptionProject> {
  const stamped: CaptionProject = {
    ...project,
    updatedAt: new Date().toISOString(),
  };

  try {
    const db = await openVault();
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(stamped);
    await txDone(tx);
  } catch {
    // Fallback to localStorage mirror without media thumbnail if IndexedDB fails
    try {
      const raw = localStorage.getItem('snapyflow_projects_v1');
      const existing: CaptionProject[] = raw ? JSON.parse(raw) : [];
      const next = [stamped, ...existing.filter((p) => p.id !== stamped.id)].slice(0, 40);
      localStorage.setItem('snapyflow_projects_v1', JSON.stringify(next));
    } catch {
      // Ignore quota errors gracefully
    }
  }

  // Always keep lightweight mirror in localStorage as extra safety backup
  try {
    const raw = localStorage.getItem('snapyflow_projects_v1');
    const existing: CaptionProject[] = raw ? JSON.parse(raw) : [];
    const lite: CaptionProject = { ...stamped, waveform: undefined };
    const next = [lite, ...existing.filter((p) => p.id !== lite.id)].slice(0, 25);
    localStorage.setItem('snapyflow_projects_v1', JSON.stringify(next));
  } catch {
    // Safe fallback if localStorage quota is full (IndexedDB retains everything)
  }

  return stamped;
}

export async function loadAllProjectsFromVault(): Promise<CaptionProject[]> {
  try {
    const db = await openVault();

    // One-time migration from legacy localStorage list
    const metaTx = db.transaction(STORE_META, 'readonly');
    const migrated = await reqResult<{ key: string; value: boolean } | undefined>(
      metaTx.objectStore(STORE_META).get(MIGRATED_KEY),
    );
    if (!migrated?.value) {
      const legacy = loadSavedProjects();
      if (legacy.length > 0) {
        const wtx = db.transaction([STORE_PROJECTS, STORE_META], 'readwrite');
        const pStore = wtx.objectStore(STORE_PROJECTS);
        for (const p of legacy) {
          pStore.put(p);
        }
        wtx.objectStore(STORE_META).put({ key: MIGRATED_KEY, value: true });
        await txDone(wtx);
      } else {
        const wtx = db.transaction(STORE_META, 'readwrite');
        wtx.objectStore(STORE_META).put({ key: MIGRATED_KEY, value: true });
        await txDone(wtx);
      }
    }

    const rtx = db.transaction(STORE_PROJECTS, 'readonly');
    const all = await reqResult<CaptionProject[]>(rtx.objectStore(STORE_PROJECTS).getAll());
    return (all || []).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
  } catch {
    return loadSavedProjects();
  }
}

export async function deleteProjectFromVault(id: string, clipIds?: string[]): Promise<void> {
  try {
    const db = await openVault();
    const tx = db.transaction([STORE_PROJECTS, STORE_MEDIA], 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(id);
    const mediaStore = tx.objectStore(STORE_MEDIA);
    mediaStore.delete(id);
    mediaStore.delete(`${id}::music`);
    if (Array.isArray(clipIds)) {
      for (const cid of clipIds) {
        mediaStore.delete(`${id}::clip::${cid}`);
      }
    }
    await txDone(tx);
  } catch {
    // Ignore errors
  }

  try {
    const raw = localStorage.getItem('snapyflow_projects_v1');
    if (raw) {
      const list: CaptionProject[] = JSON.parse(raw);
      localStorage.setItem(
        'snapyflow_projects_v1',
        JSON.stringify(list.filter((p) => p.id !== id)),
      );
    }
  } catch {
    // Ignore errors
  }
}

export async function clearVault(): Promise<void> {
  try {
    const db = await openVault();
    const tx = db.transaction([STORE_PROJECTS, STORE_MEDIA, STORE_META], 'readwrite');
    tx.objectStore(STORE_PROJECTS).clear();
    tx.objectStore(STORE_MEDIA).clear();
    tx.objectStore(STORE_META).delete(ACTIVE_KEY);
    await txDone(tx);
  } catch {
    // Ignore errors
  }
  try {
    localStorage.removeItem('snapyflow_projects_v1');
  } catch {
    // Ignore errors
  }
}

export async function saveMediaBlob(id: string, file: Blob, fileName: string): Promise<void> {
  try {
    const db = await openVault();
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    const record: StoredMediaRecord = {
      id,
      blob: file,
      fileName,
      mimeType: file.type || 'application/octet-stream',
      updatedAt: new Date().toISOString(),
    };
    tx.objectStore(STORE_MEDIA).put(record);
    await txDone(tx);
  } catch {
    // Safe fallback if browser storage quota is tight
  }
}

export async function loadMediaBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openVault();
    const tx = db.transaction(STORE_MEDIA, 'readonly');
    const rec = await reqResult<StoredMediaRecord | undefined>(
      tx.objectStore(STORE_MEDIA).get(id),
    );
    return rec?.blob ?? null;
  } catch {
    return null;
  }
}

export async function saveClipBlob(
  projectId: string,
  clipId: string,
  file: Blob,
  fileName: string,
): Promise<void> {
  await saveMediaBlob(`${projectId}::clip::${clipId}`, file, fileName);
}

export async function loadClipBlob(projectId: string, clipId: string): Promise<Blob | null> {
  const clipBlob = await loadMediaBlob(`${projectId}::clip::${clipId}`);
  if (clipBlob) return clipBlob;
  // Backward compatibility: single-clip legacy projects stored blob under project.id
  if (clipId === projectId) return loadMediaBlob(projectId);
  return null;
}

export async function deleteClipBlob(projectId: string, clipId: string): Promise<void> {
  try {
    const db = await openVault();
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.objectStore(STORE_MEDIA).delete(`${projectId}::clip::${clipId}`);
    await txDone(tx);
  } catch {
    // Ignore
  }
}

export async function saveMusicBlob(projectId: string, file: Blob, fileName: string): Promise<void> {
  await saveMediaBlob(`${projectId}::music`, file, fileName);
}

export async function loadMusicBlob(projectId: string): Promise<Blob | null> {
  return loadMediaBlob(`${projectId}::music`);
}

export async function deleteMusicBlob(projectId: string): Promise<void> {
  try {
    const db = await openVault();
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.objectStore(STORE_MEDIA).delete(`${projectId}::music`);
    await txDone(tx);
  } catch {
    // Ignore
  }
}

export async function setActiveProjectId(id: string | null): Promise<void> {
  try {
    const db = await openVault();
    const tx = db.transaction(STORE_META, 'readwrite');
    if (id) {
      tx.objectStore(STORE_META).put({ key: ACTIVE_KEY, value: id });
    } else {
      tx.objectStore(STORE_META).delete(ACTIVE_KEY);
    }
    await txDone(tx);
  } catch {
    // Ignore
  }
  try {
    if (id) localStorage.setItem('snapyflow_active_id', id);
    else localStorage.removeItem('snapyflow_active_id');
  } catch {
    // Ignore
  }
}

export async function getActiveProjectId(): Promise<string | null> {
  try {
    const db = await openVault();
    const tx = db.transaction(STORE_META, 'readonly');
    const rec = await reqResult<{ key: string; value: string } | undefined>(
      tx.objectStore(STORE_META).get(ACTIVE_KEY),
    );
    return rec?.value ?? null;
  } catch {
    try {
      return localStorage.getItem('snapyflow_active_id');
    } catch {
      return null;
    }
  }
}

/**
 * Captures a real preview frame & natural aspect ratio from an imported video file
 * so Creations displays authentic Pinterest-style visual cards immediately.
 */
export async function captureVideoPreview(
  file: Blob,
): Promise<{ thumbnailDataUrl?: string; aspectRatio?: number; durationSec?: number }> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.src = url;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('timeout')), 4500);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('video load failed'));
      };
    });

    const vw = video.videoWidth || 16;
    const vh = video.videoHeight || 9;
    const aspectRatio = Number(Math.max(0.56, Math.min(1.9, vw / vh)).toFixed(3));
    const durationSec = Number.isFinite(video.duration) ? video.duration : 0;

    // Seek to a representative non-black frame (10% in or 0.4s)
    const seekTarget = Math.min(Math.max(0.25, durationSec * 0.12), Math.max(0.25, durationSec - 0.2));
    if (durationSec > 0.3) {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 1800);
        video.onseeked = () => {
          window.clearTimeout(timer);
          resolve();
        };
        try {
          video.currentTime = seekTarget;
        } catch {
          window.clearTimeout(timer);
          resolve();
        }
      });
    }

    const maxEdge = 480;
    const scale = Math.min(1, maxEdge / Math.max(vw, vh));
    const cw = Math.max(120, Math.round(vw * scale));
    const ch = Math.max(120, Math.round(vh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { aspectRatio, durationSec };
    ctx.drawImage(video, 0, 0, cw, ch);

    const thumbnailDataUrl = canvas.toDataURL('image/jpeg', 0.78);
    return { thumbnailDataUrl, aspectRatio, durationSec };
  } catch {
    return {};
  } finally {
    URL.revokeObjectURL(url);
  }
}
