import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type WritingTheme = 'paper' | 'warm' | 'gray' | 'dark';

export interface WritingSettings {
  theme: WritingTheme;
  fontSize: number;
  lineHeight: number;
  lineWidth: number;
  indent: number;
  focusMode: boolean;
}

const STORAGE_KEY = 'wen.writing-settings';

const DEFAULTS: WritingSettings = {
  theme: 'paper',
  fontSize: 18,
  lineHeight: 1.95,
  lineWidth: 40,
  indent: 2,
  focusMode: false,
};

function readSettings(): WritingSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<WritingSettings>) };
  } catch {
    return DEFAULTS;
  }
}

interface WritingSettingsValue {
  settings: WritingSettings;
  update: (patch: Partial<WritingSettings>) => void;
  reset: () => void;
}

const WritingSettingsContext = createContext<WritingSettingsValue | null>(null);

export function WritingSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<WritingSettings>(readSettings);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.style.setProperty('--editor-font-size', `${settings.fontSize}px`);
    root.style.setProperty('--editor-line-height', String(settings.lineHeight));
    root.style.setProperty('--editor-width', `${settings.lineWidth}em`);
    root.style.setProperty('--editor-column-width', `${settings.lineWidth * settings.fontSize}px`);
    root.style.setProperty('--editor-indent', `${settings.indent}em`);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  const update = useCallback((patch: Partial<WritingSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const reset = useCallback(() => setSettings(DEFAULTS), []);

  const value = useMemo(() => ({ settings, update, reset }), [settings, update, reset]);
  return <WritingSettingsContext.Provider value={value}>{children}</WritingSettingsContext.Provider>;
}

export function useWritingSettings(): WritingSettingsValue {
  const ctx = useContext(WritingSettingsContext);
  if (!ctx) throw new Error('useWritingSettings 必须在 WritingSettingsProvider 内使用');
  return ctx;
}
