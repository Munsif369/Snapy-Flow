import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckSquare,
  Copy,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Share2,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ConnectedSocialLink,
  ExportJob,
  SocialPlatformId,
} from '../types/captions';
import { formatFileSizeShort } from '../lib/editDefaults';
import { formatTimestamp } from '../lib/audioExtractor';
import {
  loadConnectedSocialLinks,
  removeConnectedSocialLink,
  saveConnectedSocialLink,
  SOCIAL_PLATFORMS,
} from '../lib/socialLinks';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

interface ExportPageProps {
  jobs: ExportJob[];
  selectedJobId: string | null;
  onSelectJob: (id: string) => void;
  onCancelJob: (id: string) => void;
  onDeleteJob: (id: string) => void;
  onDeleteJobs?: (ids: string[]) => void;
  onClearFinished: () => void;
  onBackToEditor: () => void;
}

function PlatformGlyph({ id }: { id: SocialPlatformId }) {
  switch (id) {
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
          <path d="m10 15 5-3-5-3v6Z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />
        </svg>
      );
    case 'x':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <path d="M4 4l16 16" />
          <path d="M20 4L4 20" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
        </svg>
      );
    case 'linkedin':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
          <rect width="4" height="12" x="2" y="9" />
          <circle cx="4" cy="4" r="2" />
        </svg>
      );
    case 'threads':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94" />
        </svg>
      );
    case 'whatsapp':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
        </svg>
      );
    case 'telegram':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <path d="m22 2-7 20-4-9-9-4Z" />
          <path d="M22 2 11 13" />
        </svg>
      );
    case 'pinterest':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M10 17l2-7" />
          <path d="M9.5 11.5a3 3 0 1 1 5.5 1.5c0 2-1.5 3-3 3" />
        </svg>
      );
  }
}

export function ExportPage({
  jobs,
  selectedJobId,
  onSelectJob,
  onCancelJob,
  onDeleteJob,
  onDeleteJobs,
  onClearFinished,
  onBackToEditor,
}: ExportPageProps) {
  const [socialLinks, setSocialLinks] = useState<ConnectedSocialLink[]>([]);
  const [editingPlatform, setEditingPlatform] = useState<SocialPlatformId | null>(null);
  const [draftLink, setDraftLink] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedJobIds, setSelectedJobIds] = useState<Set<string>>(() => new Set());
  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'ids' | 'finished';
    ids: string[];
    label: string;
  } | null>(null);

  useEffect(() => {
    setSocialLinks(loadConnectedSocialLinks());
  }, []);

  const activeJob = jobs.find((j) => j.id === selectedJobId) || jobs[0] || null;
  const activeCount = jobs.filter((j) => j.status === 'processing').length;
  const readyCount = jobs.filter((j) => j.status === 'ready').length;
  const connectedMap = new Map(socialLinks.map((l) => [l.platformId, l]));

  const toggleSelectJob = (id: string) => {
    setSelectedJobIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allJobsSelected = jobs.length > 0 && jobs.every((j) => selectedJobIds.has(j.id));

  const handleToggleSelectAll = () => {
    if (allJobsSelected) setSelectedJobIds(new Set());
    else setSelectedJobIds(new Set(jobs.map((j) => j.id)));
  };

  const handleConfirmPendingDelete = () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    if (target.kind === 'finished') {
      onClearFinished();
    } else if (target.ids.length > 1 && onDeleteJobs) {
      onDeleteJobs(target.ids);
    } else {
      target.ids.forEach((id) => onDeleteJob(id));
    }
    setSelectedJobIds(new Set());
    setSelectMode(false);
  };

  const handleSaveSocial = (platformId: SocialPlatformId) => {
    if (!draftLink.trim()) {
      setLinkError('Enter a username, @handle, or profile URL.');
      return;
    }
    const prevCount = socialLinks.length;
    const next = saveConnectedSocialLink(platformId, draftLink);
    if (next.length === prevCount && !connectedMap.has(platformId)) {
      setLinkError('Please enter a valid profile URL or @handle.');
      return;
    }
    setSocialLinks(next);
    setEditingPlatform(null);
    setDraftLink('');
    setLinkError(null);
  };

  const handleRemoveSocial = (platformId: SocialPlatformId) => {
    setSocialLinks(removeConnectedSocialLink(platformId));
    if (editingPlatform === platformId) {
      setEditingPlatform(null);
      setDraftLink('');
      setLinkError(null);
    }
  };

  const handleCopyCaption = async () => {
    if (!activeJob?.captionText) return;
    try {
      await navigator.clipboard.writeText(activeJob.captionText);
      setCopiedCaption(true);
      setTimeout(() => setCopiedCaption(false), 1800);
    } catch {
      setShareFeedback('Could not copy automatically — select the caption manually.');
    }
  };

  const handleDirectFileShare = async (platformLabel?: string) => {
    if (!activeJob || activeJob.status !== 'ready' || !activeJob.blob) return;
    setShareFeedback(null);

    try {
      const file = new File([activeJob.blob], activeJob.fileName, {
        type: activeJob.mimeType || (activeJob.mediaKind === 'image' ? 'image/jpeg' : 'video/mp4'),
      });
      const canShareFiles =
        typeof navigator.share === 'function' &&
        (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] }));

      if (canShareFiles) {
        await navigator.share({
          files: [file],
          title: activeJob.title,
          text: activeJob.captionText ? activeJob.captionText.slice(0, 280) : activeJob.title,
        });
        setShareFeedback(platformLabel ? `Shared to ${platformLabel} sheet.` : 'Shared successfully.');
        return;
      }

      // Copy caption if available and guide user cleanly on desktop browsers without native file share
      if (activeJob.captionText) {
        await navigator.clipboard.writeText(activeJob.captionText).catch(() => {});
      }
      setShareFeedback(
        'Direct app sharing works on mobile and supported browsers. Download your file above and upload it straight through any connected account on the right.',
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setShareFeedback('Share sheet could not open. Download the file above and upload directly.');
    }
  };

  if (!activeJob) {
    return (
      <div className="animate-panel-in mx-auto flex w-full max-w-[960px] flex-col items-center justify-center px-4 py-16 text-center sm:px-6">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--accent-pill-bg)] text-[#7C3AED]">
          <Film className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-[var(--fg)]">
          No exports yet
        </h1>
        <p className="mt-1.5 max-w-sm text-sm text-[var(--fg-muted)]">
          Start an export from any video or photo and it will process here in the background while you keep editing.
        </p>
        <button
          type="button"
          onClick={onBackToEditor}
          className="snapy-gradient-btn mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-6 text-sm font-semibold cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Editor
        </button>
      </div>
    );
  }

  return (
    <div className="animate-panel-in mx-auto flex w-full max-w-[1260px] flex-col gap-5 px-4 py-5 pb-24 sm:px-6 lg:px-8 lg:pb-10">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-divider)] pb-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBackToEditor}
            className="neo-btn inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Keep Editing
          </button>
          <div className="min-w-0">
            <h1 className="truncate font-display text-lg font-bold tracking-tight text-[var(--fg)] sm:text-xl">
              Exports
            </h1>
            <p className="flex items-center gap-1.5 text-xs text-[var(--fg-muted)]">
              {activeCount > 0 && (
                <span className="font-medium text-[#7C3AED] tabular-nums">
                  {activeCount} processing in background
                </span>
              )}
              {activeCount > 0 && readyCount > 0 && <span aria-hidden="true">·</span>}
              {readyCount > 0 && (
                <span className="tabular-nums">{readyCount} ready</span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {jobs.length > 1 && (
            <button
              type="button"
              onClick={() => {
                if (selectMode) {
                  setSelectMode(false);
                  setSelectedJobIds(new Set());
                } else {
                  setSelectMode(true);
                }
              }}
              className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                selectMode ? 'snapy-gradient-btn' : 'neo-btn text-[var(--fg)]'
              }`}
            >
              {selectMode ? (
                <>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Done
                </>
              ) : (
                <>
                  <CheckSquare className="h-3.5 w-3.5 text-[#7C3AED]" aria-hidden="true" />
                  Select
                </>
              )}
            </button>
          )}

          {readyCount > 0 && !selectMode && (
            <button
              type="button"
              onClick={() =>
                setPendingDelete({
                  kind: 'finished',
                  ids: jobs.filter((j) => j.status !== 'processing').map((j) => j.id),
                  label:
                    readyCount === 1
                      ? '1 finished export'
                      : `${jobs.filter((j) => j.status !== 'processing').length} finished exports`,
                })
              }
              className="neo-btn inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-[var(--fg-muted)] hover:text-red-500 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear Finished
            </button>
          )}
        </div>
      </div>

      {/* Main 2-column Studio Export & Social Share Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.45fr)_380px] lg:items-start">
        {/* Left: Live Preview Stage, Progress, One-Click Instant Download & Queue */}
        <section className="space-y-4">
          <div className="neo-card overflow-hidden rounded-3xl bg-[#080A10]">
            <div className="relative flex aspect-video max-h-[58vh] w-full items-center justify-center bg-[#080A10]">
              {activeJob.status === 'ready' && activeJob.blobUrl ? (
                activeJob.mediaKind === 'image' ? (
                  <img
                    src={activeJob.blobUrl}
                    alt={activeJob.title}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <video
                    key={activeJob.blobUrl}
                    src={activeJob.blobUrl}
                    controls
                    playsInline
                    preload="metadata"
                    className="h-full w-full bg-black object-contain"
                  />
                )
              ) : activeJob.status === 'processing' ? (
                <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden px-6 py-10 text-center">
                  {activeJob.thumbnailDataUrl && (
                    <img
                      src={activeJob.thumbnailDataUrl}
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-30 blur-md"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/60 to-black/70" aria-hidden="true" />
                  <div className="relative z-10 flex w-full max-w-md flex-col items-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 backdrop-blur-md">
                      <Loader2 className="h-7 w-7 animate-spin text-[#38BDF8]" aria-hidden="true" />
                    </div>
                    <p className="mt-4 font-display text-lg font-bold text-white">
                      {activeJob.statusLabel || 'Rendering your file…'}
                    </p>
                    <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
                      {activeJob.progress}%
                    </p>
                    <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-white/15">
                      <div
                        className="progress-shimmer h-full rounded-full transition-[width] duration-150 ease-out"
                        style={{ width: `${Math.max(4, activeJob.progress)}%` }}
                      />
                    </div>
                    <p className="mt-3 text-xs text-white/75">
                      Processing in the background — you can go back and keep editing anytime.
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={onBackToEditor}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-semibold text-[#0F172A] transition hover:bg-white/90 cursor-pointer"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        Keep Editing
                      </button>
                      <button
                        type="button"
                        onClick={() => onCancelJob(activeJob.id)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white/15 px-4 text-xs font-semibold text-white transition hover:bg-red-500/80 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
                    <AlertCircle className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <p className="mt-3 font-display text-base font-bold text-white">
                    {activeJob.status === 'cancelled' ? 'Export cancelled' : 'Export failed'}
                  </p>
                  {activeJob.errorMessage && (
                    <p className="mt-1 max-w-sm text-xs text-white/70">{activeJob.errorMessage}</p>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setPendingDelete({
                        kind: 'ids',
                        ids: [activeJob.id],
                        label: activeJob.fileName,
                      })
                    }
                    className="mt-4 inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-white/15 px-4 text-xs font-semibold text-white hover:bg-red-500/80 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* File Info + One-Click Download & Direct Share Row */}
          <div className="neo-card space-y-4 rounded-3xl p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate font-display text-base font-bold text-[var(--fg)] sm:text-lg">
                  {activeJob.fileName}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--fg-muted)] tabular-nums">
                  <span>{activeJob.width}×{activeJob.height}</span>
                  <span aria-hidden="true">·</span>
                  <span className="uppercase">{activeJob.ext}</span>
                  {activeJob.durationSec ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{formatTimestamp(activeJob.durationSec)}</span>
                    </>
                  ) : null}
                  {activeJob.sizeBytes ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{formatFileSizeShort(activeJob.sizeBytes).replace(/^~/, '')}</span>
                    </>
                  ) : null}
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      activeJob.status === 'ready'
                        ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                        : activeJob.status === 'processing'
                          ? 'font-semibold text-[#7C3AED] dark:text-[#A78BFA]'
                          : 'font-semibold text-red-500'
                    }
                  >
                    {activeJob.status === 'ready'
                      ? 'Ready to download'
                      : activeJob.status === 'processing'
                        ? `${activeJob.progress}% processing`
                        : activeJob.status === 'cancelled'
                          ? 'Cancelled'
                          : 'Failed'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  setPendingDelete({
                    kind: 'ids',
                    ids: [activeJob.id],
                    label: activeJob.fileName,
                  })
                }
                aria-label="Delete export"
                title="Delete export"
                className="neo-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--fg-muted)] hover:text-red-500 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {activeJob.status === 'ready' && activeJob.blobUrl ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={activeJob.blobUrl}
                  download={activeJob.fileName}
                  className="snapy-gradient-btn inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-2xl px-5 text-sm font-semibold whitespace-nowrap sm:flex-none"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download {activeJob.ext.toUpperCase()}
                </a>

                <button
                  type="button"
                  onClick={() => void handleDirectFileShare()}
                  className="neo-btn inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-2xl px-5 text-sm font-semibold cursor-pointer whitespace-nowrap sm:flex-none"
                >
                  <Share2 className="h-4 w-4 text-[#7C3AED]" aria-hidden="true" />
                  Share File
                </button>

                {activeJob.captionText && (
                  <button
                    type="button"
                    onClick={() => void handleCopyCaption()}
                    className="neo-btn inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl px-4 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {copiedCaption ? (
                      <>
                        <Check className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
                        Copy Caption
                      </>
                    )}
                  </button>
                )}
              </div>
            ) : activeJob.status === 'processing' ? (
              <p className="text-xs text-[var(--fg-muted)]">
                Your download button will appear right here the instant rendering completes. Nothing is auto-saved until you click Download.
              </p>
            ) : null}

            {shareFeedback && (
              <p className="rounded-xl bg-[var(--surface-alt)] px-3 py-2 text-xs text-[var(--fg-muted)]">
                {shareFeedback}
              </p>
            )}
          </div>

          {/* Export Queue Strip (when 2+ jobs exist) */}
          {jobs.length > 1 && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[var(--fg-muted)]">
                  Export Queue · {jobs.length} files
                </h3>
                {selectMode && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleToggleSelectAll}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--fg)] hover:text-[#7C3AED] cursor-pointer"
                    >
                      {allJobsSelected ? (
                        <CheckSquare className="h-3.5 w-3.5 text-[#7C3AED]" aria-hidden="true" />
                      ) : (
                        <Square className="h-3.5 w-3.5 text-[var(--fg-muted)]" aria-hidden="true" />
                      )}
                      {allJobsSelected ? 'Deselect All' : 'Select All'}
                    </button>
                    <button
                      type="button"
                      disabled={selectedJobIds.size === 0}
                      onClick={() => {
                        const ids = Array.from(selectedJobIds);
                        setPendingDelete({
                          kind: 'ids',
                          ids,
                          label:
                            ids.length === 1
                              ? jobs.find((j) => j.id === ids[0])?.fileName || '1 export'
                              : `${ids.length} selected exports`,
                        });
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-lg bg-red-600 px-2.5 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-40 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      Delete{selectedJobIds.size > 0 ? ` (${selectedJobIds.size})` : ''}
                    </button>
                  </div>
                )}
              </div>
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {jobs.map((job) => {
                  const isSel = job.id === activeJob.id;
                  const isChecked = selectedJobIds.has(job.id);
                  return (
                    <button
                      key={job.id}
                      type="button"
                      onClick={() => (selectMode ? toggleSelectJob(job.id) : onSelectJob(job.id))}
                      className={`group relative flex w-[196px] shrink-0 items-center gap-2.5 rounded-2xl p-2 text-left transition-all cursor-pointer ${
                        selectMode && isChecked
                          ? 'bg-red-500/10 ring-2 ring-red-500'
                          : isSel
                            ? 'bg-[var(--accent-pill-bg)] ring-2 ring-[#7C3AED]'
                            : 'neo-card-sm'
                      }`}
                    >
                      <div className="relative flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#0F121A] text-white/60">
                        {job.thumbnailDataUrl ? (
                          <img src={job.thumbnailDataUrl} alt="" className="h-full w-full object-cover" />
                        ) : job.mediaKind === 'image' ? (
                          <ImageIcon className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Film className="h-4 w-4" aria-hidden="true" />
                        )}
                        {selectMode ? (
                          <div
                            className={`absolute inset-0 flex items-center justify-center ${
                              isChecked ? 'bg-red-500/60' : 'bg-black/45'
                            }`}
                          >
                            <span
                              className={`flex h-5 w-5 items-center justify-center rounded-md border-2 ${
                                isChecked
                                  ? 'border-white bg-red-600 text-white'
                                  : 'border-white/80 bg-transparent text-transparent'
                              }`}
                            >
                              <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
                            </span>
                          </div>
                        ) : job.status === 'processing' ? (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/60 font-mono text-[10px] font-bold text-white tabular-nums">
                            {job.progress}%
                          </div>
                        ) : job.status === 'ready' ? (
                          <div className="absolute bottom-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-white">
                            <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden="true" />
                          </div>
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-semibold text-[var(--fg)]">
                          {job.title}
                        </p>
                        <p className="text-[10px] text-[var(--fg-muted)] tabular-nums">
                          {job.status === 'processing'
                            ? `${job.progress}% · Exporting`
                            : job.status === 'ready'
                              ? `${job.ext.toUpperCase()} · Ready`
                              : job.status === 'cancelled'
                                ? 'Cancelled'
                                : 'Failed'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Right Column: Social Media Publishing & Connected Accounts */}
        <aside className="neo-card space-y-4 rounded-3xl p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--fg)]">
                Send to Social Media
              </h2>
              <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                {socialLinks.length > 0
                  ? `${socialLinks.length} connected · open directly or add more links`
                  : 'Add your social links once to share faster every time.'}
              </p>
            </div>
          </div>

          <div className="divide-y divide-[var(--border-divider)]">
            {SOCIAL_PLATFORMS.map((platform) => {
              const saved = connectedMap.get(platform.id);
              const isEditing = editingPlatform === platform.id;

              return (
                <div key={platform.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-alt)]"
                        style={{ color: platform.accent }}
                      >
                        <PlatformGlyph id={platform.id} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[var(--fg)]">
                          {platform.label}
                        </p>
                        {saved ? (
                          <a
                            href={saved.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block truncate text-[11px] font-medium text-[#7C3AED] hover:underline dark:text-[#A78BFA]"
                          >
                            {saved.handle}
                          </a>
                        ) : (
                          <p className="text-[11px] text-[var(--fg-subtle)]">Not connected</p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {saved ? (
                        <>
                          <a
                            href={platform.uploadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="snapy-gradient-btn inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-[11px] font-semibold whitespace-nowrap"
                            title={`Open ${platform.label} to post`}
                          >
                            Post
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPlatform(platform.id);
                              setDraftLink(saved.url);
                              setLinkError(null);
                            }}
                            aria-label={`Edit ${platform.label} link`}
                            className="neo-btn flex h-8 w-8 items-center justify-center rounded-xl text-[var(--fg-muted)] cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveSocial(platform.id)}
                            aria-label={`Disconnect ${platform.label}`}
                            className="neo-btn flex h-8 w-8 items-center justify-center rounded-xl text-[var(--fg-muted)] hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPlatform(platform.id);
                              setDraftLink('');
                              setLinkError(null);
                            }}
                            className="neo-btn inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <Plus className="h-3 w-3 text-[#7C3AED]" aria-hidden="true" />
                            Add Link
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <div className="mt-2.5 space-y-2 rounded-2xl bg-[var(--surface-alt)] p-2.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--fg-muted)]">
                        <Link2 className="h-3.5 w-3.5 text-[#7C3AED]" aria-hidden="true" />
                        <span>Add your {platform.label} link or handle</span>
                      </div>
                      <input
                        type="text"
                        value={draftLink}
                        onChange={(e) => {
                          setDraftLink(e.target.value);
                          setLinkError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveSocial(platform.id);
                          if (e.key === 'Escape') {
                            setEditingPlatform(null);
                            setDraftLink('');
                            setLinkError(null);
                          }
                        }}
                        placeholder={platform.placeholder}
                        autoFocus
                        className="w-full rounded-xl border border-[var(--border-divider)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--fg)] focus:border-[#7C3AED] focus:outline-none"
                      />
                      {linkError && <p className="text-[11px] text-red-500">{linkError}</p>}
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPlatform(null);
                            setDraftLink('');
                            setLinkError(null);
                          }}
                          className="neo-btn h-8 rounded-xl px-3 text-[11px] font-medium cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveSocial(platform.id)}
                          className="snapy-gradient-btn h-8 rounded-xl px-3 text-[11px] font-semibold cursor-pointer"
                        >
                          Save Link
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>
      </div>

      <ConfirmDeleteModal
        open={Boolean(pendingDelete)}
        itemLabel={pendingDelete?.label || ''}
        count={pendingDelete?.ids.length || 1}
        onCancel={() => setPendingDelete(null)}
        onConfirmDelete={handleConfirmPendingDelete}
      />
    </div>
  );
}
