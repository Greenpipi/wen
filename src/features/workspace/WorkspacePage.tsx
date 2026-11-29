import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Sidebar } from '@/features/workspace/Sidebar';
import { PageHeader } from '@/features/workspace/PageHeader';
import { EditorPane } from '@/features/workspace/EditorPane';
import { PropertiesPanel } from '@/features/workspace/PropertiesPanel';
import { WorkspaceProvider } from '@/features/workspace/WorkspaceContext';

function WorkspaceShell() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex h-full overflow-hidden bg-canvas">
      <Sidebar mobileOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader onOpenSidebar={() => setSidebarOpen(true)} />
        <div className="flex min-h-0 flex-1">
          <EditorPane />
          <PropertiesPanel />
        </div>
      </div>
    </div>
  );
}

export function WorkspacePage() {
  const { projectId, docId } = useParams<{ projectId: string; docId?: string }>();
  if (!projectId) return null;
  return (
    <WorkspaceProvider key={projectId} projectId={projectId} docId={docId}>
      <WorkspaceShell />
    </WorkspaceProvider>
  );
}
