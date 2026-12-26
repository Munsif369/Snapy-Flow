import { useEffect, useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

interface ConfirmDeleteModalProps {
  open: boolean;
  /** Short human label, e.g. `"My Video"` or `3 selected creations`. */
  itemLabel: string;
  /** Count of items being deleted (>1 switches plural copy). */
  count?: number;
  onCancel: () => void;
  onConfirmDelete: () => void;
}

/**
 * Accessible 2-step destructive delete confirmation dialog ("ask twice").
 * Step 1: confirms intent to delete.
 * Step 2: final warning before permanent deletion.
 */
export function ConfirmDeleteModal({
  open,
  itemLabel,
  count = 1,
  onCancel,
  onConfirmDelete,
}: ConfirmDeleteModalProps) {
  const [step, setStep] = useState<1 | 2>(1);

  useEffect(() => {
    if (open) setStep(1);
  }, [open, itemLabel, count]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  const isMultiple = count > 1;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
      onClick={onCancel}
    >
      <div
        className="neo-card animate-panel-in w-full max-w-sm rounded-3xl border border-[var(--border-divider)] bg-[var(--surface)] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
              step === 2 ? 'bg-red-500/15 text-red-500' : 'bg-amber-500/15 text-amber-500'
            }`}
          >
            {step === 2 ? (
              <Trash2 className="h-5 w-5" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close confirmation"
            className="neo-btn flex h-8 w-8 items-center justify-center rounded-xl text-[var(--fg-muted)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-subtle)]">
            Step {step} of 2
          </p>
          <h3
            id="confirm-delete-title"
            className="mt-1 font-display text-lg font-bold text-[var(--fg)]"
          >
            {step === 1
              ? isMultiple
                ? `Delete ${count} items?`
                : 'Delete this item?'
              : isMultiple
                ? `Are you sure? Delete ${count} permanently?`
                : 'Are you absolutely sure?'}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-muted)]">
            {step === 1 ? (
              <>
                You are about to remove <span className="font-semibold text-[var(--fg)]">{itemLabel}</span>.
                Please confirm to continue.
              </>
            ) : (
              <>
                Final check: <span className="font-semibold text-[var(--fg)]">{itemLabel}</span> will be
                permanently deleted and cannot be recovered.
              </>
            )}
          </p>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={step === 1 ? onCancel : () => setStep(1)}
            className="neo-btn min-h-[40px] rounded-xl px-4 text-xs font-semibold text-[var(--fg)] cursor-pointer"
          >
            {step === 1 ? 'Cancel' : 'Go Back'}
          </button>

          {step === 1 ? (
            <button
              type="button"
              onClick={() => setStep(2)}
              className="min-h-[40px] rounded-xl bg-amber-500 px-4 text-xs font-semibold text-white transition hover:bg-amber-600 cursor-pointer"
            >
              Yes, Continue
            </button>
          ) : (
            <button
              type="button"
              onClick={onConfirmDelete}
              className="min-h-[40px] rounded-xl bg-red-600 px-4 text-xs font-semibold text-white transition hover:bg-red-700 cursor-pointer"
            >
              Delete Forever
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
