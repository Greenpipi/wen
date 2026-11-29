import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Minimize2 } from 'lucide-react';
import { Sidebar } from '@/features/workspace/Sidebar';
import { PageHeader } from '@/features/workspace/PageHeader';
import { EditorPane } from '@/features/workspace/EditorPane';
import { PropertiesPanel } from '@/features/workspace/PropertiesPanel';
import { WorkspaceProvider } from '@/features/workspace/WorkspaceContext';
import { CommandPalette } from '@/features/workspace/CommandPalette';
import { MobileNav } from '@/features/workspace/MobileNav';
import { ModulePage } from '@/features/library/ModulePage';
import { useWritingSettings } from '@/features/settings/WritingSettings';

function WorkspaceShell({ section }: { section?: string }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const { settings, update } = useWritingSettings();
  const focus = settings.focusMode && !section;

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-canvas">
      <CommandPalette />
      <div className="flex min-h-0 flex-1">
        {!focus && <Sidebar mobileOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />}
        <div className="flex min-w-0 flex-1 flex-col">
          {section ? (
            <>
              <button
                type="button"
                className="absolute left-3 top-3 z-20 rounded border border-line bg-surface px-2 py-1 text-[11px] text-muted md:hidden"
                onClick={() => setSidebarOpen(true)}
              >
                目录
              </button>
              <ModulePage section={section} />
            </>
          ) : (
            <>
              {!focus && <PageHeader onOpenSidebar={() => setSidebarOpen(true)} onOpenProperties={() => setPropertiesOpen(true)} />}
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
      {!focus && <MobileNav section={section} onOpenSidebar={() => setSidebarOpen(true)} />}
    </div>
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
