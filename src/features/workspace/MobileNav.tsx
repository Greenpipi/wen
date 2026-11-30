import { BookOpen, FolderTree, Lightbulb, Menu, Users } from 'lucide-react';
import clsx from 'clsx';
import { useNavigate } from 'react-router-dom';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';

export function MobileNav({
  section,
  onOpenCatalog,
  onOpenMore,
}: {
  section?: string;
  onOpenCatalog: () => void;
  onOpenMore: () => void;
}) {
  const { project } = useWorkspace();
  const navigate = useNavigate();
  if (!project) return null;

  const items = [
    { key: 'catalog', label: '目录', icon: FolderTree, onClick: onOpenCatalog },
    { key: 'edit', label: '正文', icon: BookOpen, onClick: () => navigate(`/p/${project.id}`) },
    { key: 'characters', label: '人物', icon: Users, onClick: () => navigate(`/p/${project.id}/x/characters`) },
    { key: 'inspirations', label: '灵感', icon: Lightbulb, onClick: () => navigate(`/p/${project.id}/x/inspirations`) },
  ];

  return (
    <nav className="flex shrink-0 items-stretch border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
      {items.map((item) => {
        const active = item.key === 'catalog' ? false : item.key === 'edit' ? !section : section === item.key;
        const Icon = item.icon;
        return (
          <button
            key={item.key}
            type="button"
            onClick={item.onClick}
            className={clsx(
              'flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px]',
              active ? 'text-brand' : 'text-muted',
            )}
          >
            <Icon size={17} />
            {item.label}
          </button>
        );
      })}
      <button
        type="button"
        onClick={onOpenMore}
        className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] text-muted"
      >
        <Menu size={17} />
        更多
      </button>
    </nav>
  );
}
