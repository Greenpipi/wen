import { Feather } from 'lucide-react';

export function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <div
      className="flex items-center justify-center rounded-lg bg-ink text-white"
      style={{ width: size, height: size, borderRadius: size * 0.3 }}
    >
      <Feather size={size * 0.54} strokeWidth={1.8} />
    </div>
  );
}

export function Splash() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-canvas">
      <BrandMark size={34} />
      <div className="text-[13px] text-faint">正在打开保险库…</div>
    </div>
  );
}
