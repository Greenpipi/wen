import { useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import clsx from 'clsx';
import { Minimize2, X } from 'lucide-react';
import { Sidebar } from '@/features/workspace/Sidebar';
import { PageHeader } from '@/features/workspace/PageHeader';
import { EditorPane } from '@/features/workspace/EditorPane';
import { PropertiesPanel } from '@/features/workspace/PropertiesPanel';
import { WorkspaceProvider, useWorkspace } from '@/features/workspace/WorkspaceContext';
import { CommandPalette } from '@/features/workspace/CommandPalette';
import { MobileNav } from '@/features/workspace/MobileNav';
import {
  ImmersiveChromeProvider,
  useImmersiveChromeState,
} from '@/features/workspace/ImmersiveChrome';
import { ModulePage } from '@/features/library/ModulePage';
import { useWritingSettings } from '@/features/settings/WritingSettings';

function WorkspaceShell({ section }: { section?: string }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const { settings, update } = useWritingSettings();
  const { conflictNotice, dismissConflictNotice } = useWorkspace();
  const location = useLocation();
  const immersive = useImmersiveChromeState(location.pathname);
  const chromeHidden = immersive.hidden;
  const focus = settings.focusMode && !section;

  return (
    <ImmersiveChromeProvider value={immersive}>
    <div className="relative flex h-full flex-col overflow-hidden bg-canvas">
      <CommandPalette />
      <div className="flex min-h-0 flex-1">
        {!focus && <Sidebar mobileOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />}
        <div className="flex min-w-0 flex-1 flex-col">
          {section ? (
            <ModulePage section={section} />
          ) : (
            <>
              {!focus && (
                <div
                  className={clsx(
                    'shrink-0 overflow-hidden transition-[max-height,opacity] duration-200 ease-out',
                    chromeHidden ? 'max-h-0 opacity-0' : 'max-h-[260px] opacity-100',
                  )}
                >
                  <PageHeader onOpenSidebar={() => setSidebarOpen(true)} onOpenProperties={() => setPropertiesOpen(true)} />
                </div>
              )}
              <div className="flex min-h-0 flex-1">
                <EditorPane />
                {!focus && <PropertiesPanel mobileOpen={propertiesOpen} onClose={() => setPropertiesOpen(false)} />}
              </div>
            </>
          )}
        </div>
        {focus && (
          <button
            type="button"
            onClick={() => update({ focusMode: false })}
            className="absolute right-4 top-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] text-muted shadow-sm hover:border-line-strong"
          >
            <Minimize2 size={12} /> 退出专注
          </button>
        )}
      </div>
      {!focus && (
        <div
          className={clsx(
            'shrink-0 overflow-hidden transition-[max-height,opacity] duration-200 ease-out md:hidden',
            chromeHidden ? 'max-h-0 opacity-0' : 'max-h-[120px] opacity-100',
          )}
        >
          <MobileNav section={section} onOpenSidebar={() => setSidebarOpen(true)} />
        </div>
      )}
      {conflictNotice && (
        <div className="absolute left-1/2 top-3 z-30 w-[min(92vw,440px)] -translate-x-1/2 rounded-xl border border-amber-300/80 bg-amber-50 px-4 py-3 text-[12px] leading-relaxed text-amber-900 shadow-lg">
          <div className="flex items-start gap-2">
            <div className="flex-1">
              <p className="font-medium">云端有另一版更新，已保留为冲突副本</p>
              <p className="mt-0.5 text-amber-800/80">
                本机修改仍是主文档；云端那一版已另存为「{conflictNotice.titles.slice(0, 2).join('、')}
                {conflictNotice.titles.length > 2 ? ` 等 ${conflictNotice.titles.length} 篇` : ''}」的副本。
              </p>
            </div>
            <button
              type="button"
              onClick={dismissConflictNotice}
              className="shrink-0 rounded-md p-1 text-amber-700 hover:bg-amber-100"
              aria-label="关闭提示"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
    </ImmersiveChromeProvider>
  );
}

export function WorkspacePage() {
  const { projectId, docId, section } = useParams<{ projectId: string; docId?: string; section?: string }>();
  if (!projectId) return null;
  return (
    <WorkspaceProvider key={projectId} projectId={projectId} docId={docId} enableAutoSelect={!section}>
      <WorkspaceShell section={section} />
    </WorkspaceProvider>
  );
}
