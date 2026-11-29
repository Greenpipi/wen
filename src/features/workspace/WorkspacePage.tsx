import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Sidebar } from '@/features/workspace/Sidebar';
import { PageHeader } from '@/features/workspace/PageHeader';
import { EditorPane } from '@/features/workspace/EditorPane';
import { PropertiesPanel } from '@/features/workspace/PropertiesPanel';
import { WorkspaceProvider } from '@/features/workspace/WorkspaceContext';
import { ModulePage } from '@/features/library/ModulePage';

function WorkspaceShell({ section }: { section?: string }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex h-full overflow-hidden bg-canvas">
      <Sidebar mobileOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        {section ? (
          <>
            <button
              type="button"
              className="absolute left-3 top-3 z-20 rounded border border-line bg-white px-2 py-1 text-[11px] text-muted md:hidden"
              onClick={() => setSidebarOpen(true)}
            >
              目录
            </button>
            <ModulePage section={section} />
          </>
        ) : (
          <>
            <PageHeader onOpenSidebar={() => setSidebarOpen(true)} />
            <div className="flex min-h-0 flex-1">
              <EditorPane />
              <PropertiesPanel />
            </div>
          </>
        )}
      </div>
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
