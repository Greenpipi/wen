import { useRef, useState } from 'react';
import { Check, RotateCcw, Type, X } from 'lucide-react';
import clsx from 'clsx';
import { useWritingSettings, type WritingTheme } from '@/features/settings/WritingSettings';
import { FloatingPanel } from '@/components/ui/Popover';
import { Slider } from '@/components/ui/Slider';
import { Tooltip } from '@/components/ui/Tooltip';

const THEMES: { key: WritingTheme; label: string; swatch: string }[] = [
  { key: 'paper', label: '纸白', swatch: '#ffffff' },
  { key: 'warm', label: '暖黄', swatch: '#faf6ec' },
  { key: 'gray', label: '灰', swatch: '#ececea' },
  { key: 'dark', label: '深色', swatch: '#1b1a18' },
];

function SettingSlider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  suffix,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  suffix: string;
}) {
  return (
    <div className="mb-3">
      <div className="mb-1 flex items-center justify-between text-[11px] text-muted">
        <span>{label}</span>
        <span className="text-faint tabular-nums">
          {value}
          {suffix}
        </span>
      </div>
      <Slider ariaLabel={label} value={value} min={min} max={max} step={step} onChange={onChange} />
    </div>
  );
}

export function SettingsPopover({ variant = 'header' }: { variant?: 'header' | 'sidebar' }) {
  const { settings, update, reset } = useWritingSettings();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement | null>(null);
  const isSidebar = variant === 'sidebar';

  const trigger = isSidebar ? (
    <button
      ref={anchorRef}
      type="button"
      className="binder-row w-full text-left text-muted"
      data-active={open}
      onClick={() => setOpen((value) => !value)}
    >
      <span className="w-4" />
      <Type size={14} className="shrink-0 text-[#8a8378]" />
      <span className="flex-1">排版设置</span>
    </button>
  ) : (
    <button
      ref={anchorRef}
      type="button"
      aria-label="排版设置"
      className="flex h-7 items-center gap-1 rounded px-1.5 text-[11px] text-muted hover:bg-[#f2f0ec]"
      onClick={() => setOpen((value) => !value)}
    >
      <Type size={14} />
      <span className="hidden sm:inline">Aa</span>
    </button>
  );

  return (
    <>
      {isSidebar ? trigger : <Tooltip label="排版设置">{trigger}</Tooltip>}

      <FloatingPanel
        anchorRef={anchorRef}
        open={open}
        onClose={() => setOpen(false)}
        width={248}
        align={isSidebar ? 'start' : 'end'}
        className="p-3"
      >
        <div className="mb-3 flex items-center justify-between">
          <span className="text-[12px] font-medium text-ink">排版</span>
          <div className="flex items-center gap-1">
            <Tooltip label="恢复默认">
              <button
                type="button"
                aria-label="恢复默认"
                className="rounded p-1 text-faint hover:bg-black/5"
                onClick={reset}
              >
                <RotateCcw size={12} />
              </button>
            </Tooltip>
            <Tooltip label="关闭">
              <button
                type="button"
                aria-label="关闭"
                className="rounded p-1 text-faint hover:bg-black/5"
                onClick={() => setOpen(false)}
              >
                <X size={12} />
              </button>
            </Tooltip>
          </div>
        </div>

        <div className="mb-3">
          <div className="field-label">主题</div>
          <div className="flex gap-1.5">
            {THEMES.map((theme) => (
              <button
                key={theme.key}
                type="button"
                onClick={() => update({ theme: theme.key })}
                className={clsx(
                  'flex flex-1 flex-col items-center gap-1 rounded-md border px-1 py-1.5 text-[10px]',
                  settings.theme === theme.key ? 'border-brand text-ink' : 'border-line text-faint',
                )}
              >
                <span
                  className="flex h-5 w-5 items-center justify-center rounded-full border border-line"
                  style={{ background: theme.swatch }}
                >
                  {settings.theme === theme.key && (
                    <Check size={10} className={theme.key === 'dark' ? 'text-white' : 'text-ink'} />
                  )}
                </span>
                {theme.label}
              </button>
            ))}
          </div>
        </div>

        <SettingSlider
          label="字号"
          value={settings.fontSize}
          min={14}
          max={32}
          step={1}
          suffix="px"
          onChange={(value) => update({ fontSize: value })}
        />
        <SettingSlider
          label="行高"
          value={settings.lineHeight}
          min={1.4}
          max={2.4}
          step={0.05}
          suffix=""
          onChange={(value) => update({ lineHeight: value })}
        />
        <SettingSlider
          label="行宽"
          value={settings.lineWidth}
          min={28}
          max={52}
          step={1}
          suffix="字"
          onChange={(value) => update({ lineWidth: value })}
        />
        <SettingSlider
          label="首行缩进"
          value={settings.indent}
          min={0}
          max={2}
          step={0.5}
          suffix="em"
          onChange={(value) => update({ indent: value })}
        />

        <div className="mt-1 flex items-center justify-between border-t border-line pt-3">
          <span className="text-[11px] text-muted">专注模式</span>
          <button
            type="button"
            aria-pressed={settings.focusMode}
            aria-label="专注模式"
            onClick={() => update({ focusMode: !settings.focusMode })}
            className={clsx(
              'relative h-5 w-9 rounded-full transition-colors',
              settings.focusMode ? 'bg-brand' : 'bg-[#ded9d1]',
            )}
          >
            <span
              className={clsx(
                'absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform',
                settings.focusMode ? 'translate-x-[18px]' : 'translate-x-0.5',
              )}
            />
          </button>
        </div>
        <p className="mt-2 text-[10px] leading-4 text-faint">设置只保存在此设备。专注模式会隐藏侧栏与属性面板。</p>
      </FloatingPanel>
    </>
  );
}
