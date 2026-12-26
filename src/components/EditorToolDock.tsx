import { Eraser, Subtitles, Wand2 } from 'lucide-react';
import type { StudioInspectorTab } from '../types/captions';

export interface EditorToolDefinition {
  id: Exclude<StudioInspectorTab, 'export'>;
  label: string;
  Icon: typeof Subtitles;
}

export const EDITOR_TOOLS: EditorToolDefinition[] = [
  { id: 'captions', label: 'Captions', Icon: Subtitles },
  { id: 'enhance', label: 'Enhance', Icon: Wand2 },
  { id: 'watermark', label: 'Watermark', Icon: Eraser },
];

interface EditorToolDockProps {
  activeTool: StudioInspectorTab | null;
  onSelectTool: (tool: Exclude<StudioInspectorTab, 'export'>) => void;
}

export function EditorToolDock({
  activeTool,
  onSelectTool,
}: EditorToolDockProps) {
  return (
    <nav
      aria-label="Editing tools"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border-divider)] bg-[var(--surface)]/95 pb-safe backdrop-blur-md lg:left-[244px]"
    >
      <div className="mx-auto grid h-16 max-w-md grid-cols-3 items-center px-3">
        {EDITOR_TOOLS.map(({ id, label, Icon }) => {
          const isActive = activeTool === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTool(id)}
              aria-pressed={isActive}
              className={`relative flex h-full flex-col items-center justify-center gap-1 px-2 transition-colors cursor-pointer ${
                isActive
                  ? 'text-[#7C3AED] dark:text-[#A78BFA]'
                  : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="snapy-gradient-fill animate-dock-indicator absolute top-0 left-1/2 h-[3px] w-10 -translate-x-1/2 rounded-b-full"
                />
              )}
              <Icon
                className={`h-5 w-5 transition-transform duration-150 ${isActive ? 'scale-110' : 'group-hover:scale-105'}`}
                strokeWidth={isActive ? 2.3 : 1.85}
                aria-hidden="true"
              />
              <span
                className={`text-[11px] leading-none whitespace-nowrap ${
                  isActive ? 'font-bold' : 'font-medium'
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
