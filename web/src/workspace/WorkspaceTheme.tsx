import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { parseWorkspaceTheme, resolveWorkspaceTheme, WORKSPACE_THEME_KEY, type WorkspaceThemePreference } from './theme.ts';

const ThemeContext = createContext({ preference: 'system' as WorkspaceThemePreference, setPreference: (_value: WorkspaceThemePreference) => {} });
const mediaQuery = '(prefers-color-scheme: dark)';
function storedPreference() {
  try { return parseWorkspaceTheme(localStorage.getItem(WORKSPACE_THEME_KEY)); }
  catch { return 'system' as const; }
}
export function WorkspaceThemeProvider({ children }: { children: ReactNode }) {
  const [preference, updatePreference] = useState(storedPreference);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia(mediaQuery).matches);
  useEffect(() => {
    const media = window.matchMedia(mediaQuery);
    const changed = () => setSystemDark(media.matches);
    changed();
    media.addEventListener('change', changed);
    const storageChanged = (event: StorageEvent) => {
      if (event.key === WORKSPACE_THEME_KEY || event.key === null) updatePreference(storedPreference());
    };
    window.addEventListener('storage', storageChanged);
    return () => { media.removeEventListener('change', changed); window.removeEventListener('storage', storageChanged); };
  }, []);
  useLayoutEffect(() => {
    document.documentElement.dataset.workspaceTheme = resolveWorkspaceTheme(preference, systemDark);
  }, [preference, systemDark]);
  const setPreference = (next: WorkspaceThemePreference) => {
    updatePreference(next);
    try { localStorage.setItem(WORKSPACE_THEME_KEY, next); } catch { /* Still works for this tab when storage is blocked. */ }
  };
  return <ThemeContext.Provider value={{ preference, setPreference }}>{children}</ThemeContext.Provider>;
}
export function WorkspaceThemeControl() {
  const { preference, setPreference } = useContext(ThemeContext);
  const Icon = preference === 'light' ? Sun : preference === 'dark' ? Moon : Monitor;
  return <label className="workspace-theme-control" title="界面外观，仅影响工作台，不改变看板主题或业务色值">
    <Icon size={16} aria-hidden="true" />
    <span className="workspace-theme-label">界面外观</span>
    <select aria-label="界面外观（不改变看板主题）" value={preference} onChange={(event) => setPreference(parseWorkspaceTheme(event.target.value))}>
      <option value="system">跟随系统</option>
      <option value="light">浅色</option>
      <option value="dark">深色</option>
    </select>
  </label>;
}
