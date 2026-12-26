import { useEffect, useRef, useState } from 'react';
import {
  Home,
  Scissors,
  LayoutGrid,
  Menu,
  Upload,
  AtSign,
  Globe,
  ExternalLink,
  X,
  Download,
  Loader2,
} from 'lucide-react';
import type { AppView } from '../types/captions';
import { PWAInstallButton } from './PWAControls';

const LOGO_URL = '/assets/aistudio/snapyflow_logo_3086be03.png';
const ZEROCOGNIS_URL = 'https://www.zerocognis.com/';

interface SocialLink {
  id: string;
  label: string;
  handle: string;
  href: string;
  accent: string;
  icon: 'instagram' | 'facebook' | 'youtube' | 'twitter' | 'linkedin';
}

const SOCIAL_LINKS: SocialLink[] = [
  {
    id: 'instagram',
    label: 'Instagram',
    handle: '@zerocognis.hq',
    href: 'https://www.instagram.com/zerocognis.hq/',
    accent: 'text-[#E1306C]',
    icon: 'instagram',
  },
  {
    id: 'facebook',
    label: 'Facebook',
    handle: 'zerocognis',
    href: 'https://www.facebook.com/zerocognis/',
    accent: 'text-[#1877F2]',
    icon: 'facebook',
  },
  {
    id: 'youtube',
    label: 'YouTube',
    handle: '@zerocognis',
    href: 'https://www.youtube.com/@zerocognis',
    accent: 'text-[#FF0000]',
    icon: 'youtube',
  },
  {
    id: 'twitter',
    label: 'X (Twitter)',
    handle: '@zerocognis',
    href: 'https://x.com/zerocognis',
    accent: 'text-[#1D9BF0]',
    icon: 'twitter',
  },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    handle: 'zerocognis',
    href: 'https://www.linkedin.com/company/zerocognis/',
    accent: 'text-[#0A66C2]',
    icon: 'linkedin',
  },
];

function SocialIcon({ kind }: { kind: SocialLink['icon'] }) {
  switch (kind) {
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
          <path d="m10 15 5-3-5-3v6Z" />
        </svg>
      );
    case 'twitter':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z" />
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
  }
}

interface AppNavigationProps {
  activeView: AppView;
  creationsCount: number;
  hasActiveProject: boolean;
  onNavigate: (view: AppView) => void;
  onTriggerImport: () => void;
}

const VIEW_TITLES: Record<AppView, string> = {
  home: 'Home',
  edits: 'Edits',
  creations: 'Creations',
  settings: 'Settings',
  exports: 'Exports',
};

export function DesktopSidebar({
  activeView,
  creationsCount,
  onNavigate,
  onTriggerImport,
}: AppNavigationProps) {
  const navItems: Array<{
    id: AppView;
    label: string;
    Icon: typeof Home;
    count?: number;
  }> = [
    { id: 'home', label: 'Home', Icon: Home },
    { id: 'edits', label: 'Edits', Icon: Scissors },
    { id: 'creations', label: 'Creations', Icon: LayoutGrid, count: creationsCount },
  ];

  return (
    <aside
      aria-label="Sidebar navigation"
      className="fixed inset-y-0 left-0 z-40 hidden w-[244px] flex-col border-r border-[var(--border-divider)] bg-[var(--surface)] px-4 py-5 lg:flex"
    >
      {/* Single Desktop Brand Logo + clickable by ZeroCognis */}
      <div className="flex items-center gap-3 rounded-2xl px-1.5 py-1">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded-xl"
          aria-label="Go to SnapyFlow Home"
        >
          <img
            src={LOGO_URL}
            alt="SnapyFlow"
            className="h-11 w-11 shrink-0 rounded-[13px] object-cover shadow-sm"
          />
        </button>
        <div className="flex flex-col leading-tight min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="text-left font-display text-lg font-bold tracking-tight text-[var(--fg)] cursor-pointer hover:opacity-80"
          >
            SnapyFlow
          </button>
          <a
            href={ZEROCOGNIS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-medium text-[var(--fg-muted)] transition-colors hover:text-[#7C3AED] hover:underline"
          >
            by ZeroCognis
          </a>
        </div>
      </div>

      {/* Primary Import Action */}
      <button
        type="button"
        onClick={onTriggerImport}
        className="snapy-gradient-btn mt-6 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold cursor-pointer"
      >
        <Upload className="h-4 w-4" aria-hidden="true" />
        Import Media
      </button>

      {/* Main Nav Links: Home, Edits, Creations */}
      <nav className="mt-7 flex-1 space-y-1.5" aria-label="Primary">
        {navItems.map(({ id, label, Icon, count }) => {
          const isActive = activeView === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className={`relative flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all cursor-pointer ${
                isActive
                  ? 'bg-[var(--accent-pill-bg)] text-[var(--fg)] font-semibold'
                  : 'text-[var(--fg-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--fg)]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="snapy-gradient-fill absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-full"
                />
              )}
              <span className="flex items-center gap-3">
                <Icon
                  className={`h-[18px] w-[18px] ${
                    isActive ? 'text-[#7C3AED]' : 'text-[var(--fg-subtle)]'
                  }`}
                  strokeWidth={isActive ? 2.2 : 1.9}
                  aria-hidden="true"
                />
                <span>{label}</span>
              </span>
              {typeof count === 'number' && count > 0 && (
                <span className="font-mono text-xs tabular-nums text-[var(--fg-subtle)]">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Install Action */}
      <div className="border-t border-[var(--border-divider)] pt-4">
        <PWAInstallButton alwaysShowGuide fullWidth />
      </div>
    </aside>
  );
}

export function TopAppBar({
  activeView,
  hasActiveProject,
  exportJobCount = 0,
  activeExportCount = 0,
  activeExportPct = 0,
  onNavigate,
}: Pick<AppNavigationProps, 'activeView' | 'hasActiveProject' | 'onNavigate'> & {
  exportJobCount?: number;
  activeExportCount?: number;
  activeExportPct?: number;
}) {
  const isSettingsOpen = activeView === 'settings';
  const [connectOpen, setConnectOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!connectOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setConnectOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConnectOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [connectOpen]);

  return (
    <header className="sticky top-0 z-30 h-16 w-full border-b border-[var(--border-divider)] bg-[var(--surface)]/95 backdrop-blur-md">
      <div className="flex h-full items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Mobile/Tablet Logo (hidden on desktop -> ZERO duplicate logos) */}
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0 lg:hidden">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="shrink-0 cursor-pointer rounded-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
            aria-label="Go to SnapyFlow Home"
          >
            <img
              src={LOGO_URL}
              alt="SnapyFlow"
              className="h-10 w-10 rounded-[12px] object-cover shadow-sm"
            />
          </button>
          <div className="flex flex-col text-left leading-tight">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="text-left font-display text-[17px] font-bold tracking-tight text-[var(--fg)] cursor-pointer hover:opacity-80"
            >
              SnapyFlow
            </button>
            <a
              href={ZEROCOGNIS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-medium text-[var(--fg-muted)] transition-colors hover:text-[#7C3AED] hover:underline"
            >
              by ZeroCognis
            </a>
          </div>
        </div>

        {/* Desktop current page heading */}
        <div className="hidden items-center gap-2 lg:flex">
          <h2 className="font-display text-base font-semibold text-[var(--fg)]">
            {activeView === 'edits' && hasActiveProject ? 'Edit Studio' : VIEW_TITLES[activeView]}
          </h2>
        </div>

        {/* Top-right Exports Queue (when active/ready) + @ Connect button + 3-line Menu Settings Icon */}
        <div className="flex items-center gap-2" ref={popoverRef}>
          {exportJobCount > 0 && activeView !== 'exports' && (
            <button
              type="button"
              onClick={() => {
                setConnectOpen(false);
                onNavigate('exports');
              }}
              aria-label="Open Exports page"
              title="Open Exports"
              className={`inline-flex h-10 items-center gap-1.5 rounded-2xl px-3 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeExportCount > 0 ? 'snapy-gradient-btn' : 'neo-btn text-[var(--fg)]'
              }`}
            >
              {activeExportCount > 0 ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span className="font-mono tabular-nums">{activeExportPct}%</span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5 text-[#7C3AED]" aria-hidden="true" />
                  <span className="hidden sm:inline">Exports</span>
                  <span className="font-mono tabular-nums text-[var(--fg-muted)]">{exportJobCount}</span>
                </>
              )}
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setConnectOpen((v) => !v)}
              aria-label="Connect with ZeroCognis"
              aria-expanded={connectOpen}
              title="Connect with us"
              className={`flex h-10 w-10 items-center justify-center rounded-2xl transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                connectOpen ? 'snapy-gradient-btn' : 'neo-btn text-[var(--fg)]'
              }`}
            >
              <AtSign className="h-[19px] w-[19px]" strokeWidth={2.1} aria-hidden="true" />
            </button>

            {connectOpen && (
              <div
                role="dialog"
                aria-label="Connect with ZeroCognis"
                className="neo-card absolute right-0 top-12 z-50 w-[290px] rounded-2xl border border-[var(--border-divider)] bg-[var(--surface)] p-3.5 shadow-xl"
              >
                <div className="mb-2.5 flex items-center justify-between">
                  <div>
                    <p className="font-display text-sm font-bold text-[var(--fg)]">
                      Connect with us
                    </p>
                    <p className="text-[11px] text-[var(--fg-muted)]">ZeroCognis official links</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConnectOpen(false)}
                    aria-label="Close connect menu"
                    className="neo-btn flex h-7 w-7 items-center justify-center rounded-lg text-[var(--fg-muted)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Primary Website Link */}
                <a
                  href={ZEROCOGNIS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setConnectOpen(false)}
                  className="snapy-gradient-btn mb-2.5 flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition-opacity hover:opacity-95"
                >
                  <span className="flex items-center gap-2">
                    <Globe className="h-4 w-4" aria-hidden="true" />
                    www.zerocognis.com
                  </span>
                  <ExternalLink className="h-3.5 w-3.5 opacity-85" aria-hidden="true" />
                </a>

                {/* Social Links matching ZeroCognis handles */}
                <div className="flex flex-wrap gap-1.5">
                  {SOCIAL_LINKS.map((item) => (
                    <a
                      key={item.id}
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setConnectOpen(false)}
                      title={`${item.label}: ${item.handle}`}
                      className="neo-btn inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium text-[var(--fg)] transition-transform hover:-translate-y-0.5 active:scale-95"
                    >
                      <span className={`flex h-5 w-5 items-center justify-center rounded-full bg-[var(--surface-alt)] ${item.accent}`}>
                        <SocialIcon kind={item.icon} />
                      </span>
                      <span>{item.handle}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setConnectOpen(false);
              onNavigate(isSettingsOpen ? 'home' : 'settings');
            }}
            aria-label="Open settings"
            aria-pressed={isSettingsOpen}
            title="Settings"
            className={`flex h-10 w-10 items-center justify-center rounded-2xl transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
              isSettingsOpen ? 'snapy-gradient-btn' : 'accent-icon-btn'
            }`}
          >
            <Menu className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}

export function MobileBottomNav({
  activeView,
  onNavigate,
}: Pick<AppNavigationProps, 'activeView' | 'onNavigate'>) {
  const items: Array<{ id: AppView; label: string; Icon: typeof Home }> = [
    { id: 'home', label: 'Home', Icon: Home },
    { id: 'edits', label: 'Edits', Icon: Scissors },
    { id: 'creations', label: 'Creations', Icon: LayoutGrid },
  ];

  return (
    <nav
      aria-label="Bottom navigation"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border-divider)] bg-[var(--surface)]/95 pb-safe backdrop-blur-md lg:hidden"
    >
      <div className="grid h-16 grid-cols-3 items-center px-3">
        {items.map(({ id, label, Icon }) => {
          const isActive = activeView === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className={`relative mx-auto flex h-full min-w-[78px] flex-col items-center justify-center gap-1 px-3 transition-colors cursor-pointer ${
                isActive
                  ? 'text-[var(--fg)]'
                  : 'text-[var(--fg-subtle)] hover:text-[var(--fg-muted)]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="snapy-gradient-fill absolute top-0 left-1/2 h-[3px] w-10 -translate-x-1/2 rounded-b-full"
                />
              )}
              <Icon
                className="h-[22px] w-[22px]"
                strokeWidth={isActive ? 2.25 : 1.75}
                aria-hidden="true"
              />
              <span
                className={`text-[11px] leading-none ${
                  isActive ? 'font-semibold text-[var(--fg)]' : 'font-medium'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
