import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import clsx from 'clsx';

export function Checkbox({
  checked,
  onChange,
  children,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label
      className={clsx(
        'flex cursor-pointer items-start gap-2.5 text-[12px] leading-5 text-muted',
        className,
      )}
    >
      <span className="relative mt-0.5 h-4 w-4 shrink-0">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          className="peer h-4 w-4 appearance-none rounded border border-line bg-surface transition-colors checked:border-brand checked:bg-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9c2f5]"
        />
        <Check
          size={11}
          strokeWidth={3}
          className="pointer-events-none absolute inset-0 m-auto text-white opacity-0 transition-opacity peer-checked:opacity-100"
        />
      </span>
      <span className="min-w-0">{children}</span>
    </label>
  );
}
