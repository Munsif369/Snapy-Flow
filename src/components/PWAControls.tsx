import { useState } from 'react';
import { Download, Smartphone, Monitor, WifiOff, X, Check } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({
  alwaysShowGuide = false,
  fullWidth = false,
}: {
  alwaysShowGuide?: boolean;
  fullWidth?: boolean;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showModal, setShowModal] = useState(false);

  if (isInstalled) {
    return alwaysShowGuide ? (
      <span className="inline-flex items-center gap-1.5 px-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
        Installed as app
      </span>
    ) : null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowModal(true);
  };

  if (!isInstallable && !isIOS && !alwaysShowGuide) return null;

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`neo-btn inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4] ${
          fullWidth ? 'w-full' : ''
        }`}
      >
        <Download className="h-4 w-4 text-[#06B6D4]" aria-hidden="true" />
        {isInstallable ? 'Install App' : isIOS ? 'Install on iPhone' : 'Install App'}
      </button>

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setShowModal(false)}
        >
          <div
            className="neo-card animate-panel-in w-full max-w-md rounded-2xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-bold text-[var(--fg)]">Install SnapyFlow</h3>
                <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                  Add to your home screen or desktop taskbar
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="neo-btn flex h-9 w-9 items-center justify-center rounded-lg text-[var(--fg-muted)] cursor-pointer"
                aria-label="Close install guide"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-3 text-sm text-[var(--fg)]">
              <div className="neo-inset rounded-xl p-4">
                <div className="flex items-center gap-2 font-semibold">
                  <Smartphone className="h-4 w-4 text-[#06B6D4]" aria-hidden="true" />
                  Android &amp; iPhone / iPad
                </div>
                {isIOS ? (
                  <ol className="mt-2 space-y-1 text-xs leading-relaxed text-[var(--fg-muted)]">
                    <li>1. Tap the <strong>Share</strong> button in Safari.</li>
                    <li>2. Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                    <li>3. Launch SnapyFlow full-screen like a native app.</li>
                  </ol>
                ) : (
                  <p className="mt-2 text-xs leading-relaxed text-[var(--fg-muted)]">
                    Open your browser menu (<strong>⋮</strong>) and tap <strong>Install app</strong> or{' '}
                    <strong>Add to Home screen</strong>.
                  </p>
                )}
              </div>

              <div className="neo-inset rounded-xl p-4">
                <div className="flex items-center gap-2 font-semibold">
                  <Monitor className="h-4 w-4 text-[#7C3AED]" aria-hidden="true" />
                  Windows / Mac / Chromebook
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--fg-muted)]">
                  In Chrome, Edge, or Brave, click the <strong>Install</strong> icon inside the right edge of the address bar.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="snapy-gradient-btn mt-5 w-full rounded-xl py-2.5 text-sm font-semibold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-950/90 px-3.5 py-2 text-xs font-medium text-amber-100 shadow-lg lg:bottom-4"
    >
      <WifiOff className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
      Offline — Saved projects remain editable
    </div>
  );
}
