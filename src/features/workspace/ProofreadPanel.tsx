import { useMemo } from 'react';
import { X } from 'lucide-react';
import clsx from 'clsx';
import { proofread, type ProofreadSeverity } from '@/lib/text/proofread';

const STYLE: Record<ProofreadSeverity, string> = {
  error: 'bg-[#fbeeeb] text-danger',
  warn: 'bg-[#fbf3e6] text-[#8a6420]',
  info: 'bg-[#eef2f6] text-[#4a6b82]',
};
const LABEL: Record<ProofreadSeverity, string> = { error: '确定', warn: '建议', info: '提示' };

export function ProofreadPanel({
  text,
  onClose,
  onLocate,
}: {
  text: string;
  onClose: () => void;
  onLocate: (needle: string) => void;
}) {
  const issues = useMemo(() => proofread(text), [text]);
  const counts = useMemo(
    () => ({
      error: issues.filter((item) => item.severity === 'error').length,
      warn: issues.filter((item) => item.severity === 'warn').length,
      info: issues.filter((item) => item.severity === 'info').length,
    }),
    [issues],
  );

  return (
    <div className="fixed inset-0 z-[55] flex justify-end bg-black/20" onClick={onClose}>
      <aside
        className="wen-fade flex h-full w-full max-w-[380px] flex-col border-l border-line bg-surface shadow-[-12px_0_32px_rgba(30,25,20,0.12)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div>
            <div className="text-[13px] font-medium text-ink">校对</div>
            <div className="mt-0.5 text-[10px] text-faint">
              确定 {counts.error} · 建议 {counts.warn} · 提示 {counts.info}
            </div>
          </div>
          <button type="button" className="rounded p-1 text-faint hover:bg-black/5" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {issues.length === 0 ? (
            <div className="px-2 py-10 text-center text-[12px] text-faint">没有发现明显问题。校对只做规则检查，不会改动正文。</div>
          ) : (
            <div className="space-y-2">
              {issues.map((issue) => (
                <div key={issue.id} className="rounded-md border border-line bg-canvas px-3 py-2">
                  <div className="mb-1 flex items-center gap-2">
                    <span className={clsx('rounded px-1.5 py-0.5 text-[10px]', STYLE[issue.severity])}>{LABEL[issue.severity]}</span>
                    <span className="text-[12px] text-ink">{issue.message}</span>
                  </div>
                  <div className="text-[11px] leading-5 text-muted">…{issue.excerpt}…</div>
                  <div className="mt-1 flex items-center justify-between">
                    <span className="text-[11px] text-brand">建议：{issue.suggestion}</span>
                    <button
                      type="button"
                      className="text-[10px] text-muted underline decoration-line underline-offset-2 hover:text-ink"
                      onClick={() => onLocate(issue.excerpt.trim())}
                    >
                      定位
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="border-t border-line px-4 py-2 text-[10px] leading-4 text-faint">
          规则校对只提示确定性问题和常见搭配，改写类建议请自行判断。
        </div>
      </aside>
    </div>
  );
}
