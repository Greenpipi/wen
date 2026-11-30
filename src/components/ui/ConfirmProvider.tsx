import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn>(async () => false);

export function useConfirm() {
  return useContext(ConfirmContext);
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ options: ConfirmOptions; resolve: (value: boolean) => void } | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  const confirm = useCallback<ConfirmFn>(
    (options) => new Promise<boolean>((resolve) => setState({ options, resolve })),
    [],
  );

  const settle = useCallback((result: boolean) => {
    setState((prev) => {
      prev?.resolve(result);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!state) return;
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        settle(false);
      }
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [state, settle]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {state &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 px-5"
            onMouseDown={() => settle(false)}
          >
            <div
              role="alertdialog"
              aria-modal="true"
              aria-label={state.options.title}
              className="wen-fade w-full max-w-[360px] rounded-xl border border-line bg-surface p-5 shadow-2xl"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <h3 className="text-[14px] font-medium text-ink">{state.options.title}</h3>
              {state.options.description && (
                <p className="mt-1.5 text-[12px] leading-5 text-muted">{state.options.description}</p>
              )}
              <div className="mt-5 flex justify-end gap-2">
                <button
                  ref={cancelRef}
                  type="button"
                  className="btn h-8 px-3 text-[12px]"
                  onClick={() => settle(false)}
                >
                  {state.options.cancelLabel ?? '取消'}
                </button>
                <button
                  type="button"
                  className="btn h-8 px-3 text-[12px] border-transparent text-white"
                  style={{ background: state.options.danger ? 'var(--danger)' : 'var(--brand)' }}
                  onClick={() => settle(true)}
                >
                  {state.options.confirmLabel ?? '确定'}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </ConfirmContext.Provider>
  );
}
