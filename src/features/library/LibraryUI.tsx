import type { ReactNode } from 'react';
import clsx from 'clsx';
import { Lock } from 'lucide-react';
import { Collapse } from '@/components/Collapse';
import { useImmersiveChrome } from '@/features/workspace/ImmersiveChrome';

export function ModuleHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  const { hidden: chromeHidden } = useImmersiveChrome();
  return (
    <header
      className={clsx(
        'shrink-0 border-b transition-colors duration-200',
        chromeHidden ? 'border-transparent' : 'border-line',
      )}
    >
      <Collapse open={!chromeHidden}>
        <div className="mx-auto flex max-w-[920px] items-end justify-between gap-2 px-6 pb-4 pt-5 md:gap-4 md:px-10">
          <div className="min-w-0">
            {subtitle && <div className="mb-1 truncate text-[11px] text-faint">{subtitle}</div>}
            <h1 className="truncate font-serif text-[20px] leading-tight text-ink md:text-[24px]">{title}</h1>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 md:gap-2">{actions}</div>
        </div>
      </Collapse>
    </header>
  );
}

export function ModuleBody({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[920px] px-6 py-6 md:px-10">{children}</div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-[380px] flex-col items-center py-16 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-[#fbfaf8] text-muted">
        {icon}
      </div>
      <div className="text-[15px] font-medium text-ink">{title}</div>
      {hint && <p className="mt-1.5 text-[12px] leading-6 text-muted">{hint}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function EncryptedTag() {
  return (
    <span className="hidden items-center gap-1 text-[10px] text-faint sm:inline-flex">
      <Lock size={10} /> 已加密
    </span>
  );
}

export function Pill({
  active,
  onClick,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'rounded-full border px-2.5 py-1 text-[11px] transition-colors',
        active
          ? 'border-transparent bg-ink text-white'
          : 'border-line bg-white text-muted hover:border-line-strong',
      )}
    >
      {children}
    </button>
  );
}

export function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mb-3">
      <div className="field-label">{label}</div>
      {children}
    </div>
  );
}
