import type { CaptionProject, TimelineClip } from '../types/captions';

export interface TimelineClipOffset {
  clip: TimelineClip;
  index: number;
  localStart: number;
  localEnd: number;
  duration: number;
  globalStart: number;
  globalEnd: number;
}

export function getClipLocalBounds(clip: TimelineClip): { start: number; end: number; duration: number } {
  const rawDur = Math.max(0.1, Number.isFinite(clip.durationSec) ? clip.durationSec : 0.1);
  const start = Math.max(0, Math.min(rawDur - 0.1, clip.trimStartSec || 0));
  const end =
    clip.trimEndSec && clip.trimEndSec > start
      ? Math.min(rawDur, clip.trimEndSec)
      : rawDur;
  return {
    start,
    end,
    duration: Math.max(0.1, end - start),
  };
}

/**
 * Returns the ordered clip list for a project, synthesizing a single implicit clip
 * for legacy single-video projects so existing projects work identically.
 */
export function getEffectiveClips(
  project: CaptionProject | null,
  fallbackDurationSec = 0,
): TimelineClip[] {
  if (!project) return [];
  if (Array.isArray(project.clips) && project.clips.length > 0) {
    return project.clips;
  }
  if (project.mediaKind === 'image') return [];
  return [
    {
      id: project.id,
      fileName: project.fileName,
      durationSec: Math.max(0, project.durationSec || fallbackDurationSec || 0),
      thumbnailDataUrl: project.thumbnailDataUrl,
      aspectRatio: project.aspectRatio,
    },
  ];
}

export function buildClipTimelineOffsets(clips: TimelineClip[]): {
  offsets: TimelineClipOffset[];
  totalDuration: number;
} {
  const offsets: TimelineClipOffset[] = [];
  let cursor = 0;

  clips.forEach((clip, index) => {
    const rawDur = Number.isFinite(clip.durationSec) && clip.durationSec > 0 ? clip.durationSec : 0;
    const start = rawDur > 0.1 ? Math.max(0, Math.min(rawDur - 0.1, clip.trimStartSec || 0)) : 0;
    const end =
      rawDur > 0
        ? clip.trimEndSec && clip.trimEndSec > start
          ? Math.min(rawDur, clip.trimEndSec)
          : rawDur
        : 0;
    const duration = Math.max(0, end - start);
    const globalStart = cursor;
    const globalEnd = cursor + duration;
    offsets.push({
      clip,
      index,
      localStart: start,
      localEnd: end,
      duration,
      globalStart,
      globalEnd,
    });
    cursor = globalEnd;
  });

  return { offsets, totalDuration: cursor };
}

export function findClipAtGlobalTime(
  offsets: TimelineClipOffset[],
  globalTime: number,
): { entry: TimelineClipOffset; localTime: number } | null {
  if (offsets.length === 0) return null;
  const safe = Math.max(0, globalTime);
  for (let i = 0; i < offsets.length; i++) {
    const entry = offsets[i];
    const isLast = i === offsets.length - 1;
    if (isLast || safe < entry.globalEnd - 0.005) {
      const localOffset = Math.max(0, safe - entry.globalStart);
      const localTime =
        entry.duration > 0
          ? Math.min(entry.localEnd, entry.localStart + localOffset)
          : entry.localStart + localOffset;
      return { entry, localTime };
    }
  }
  const last = offsets[offsets.length - 1];
  return { entry: last, localTime: last.localEnd };
}

export function moveClipInList<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length
  ) {
    return list;
  }
  const next = list.slice();
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}
