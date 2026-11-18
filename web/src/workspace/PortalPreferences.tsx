import { createContext, useContext, useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { parsePreferences, preferenceKey, type PortalPreferences } from '../pages/portal-preferences.ts';

interface PreferencesState {
  prefs: PortalPreferences;
  setPrefs: Dispatch<SetStateAction<PortalPreferences>>;
  storageError: string;
}

const PreferencesContext = createContext<PreferencesState | null>(null);

export function PortalPreferencesProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const key = preferenceKey(userId);
  const [prefs, setPrefs] = useState(() => {
    try { return parsePreferences(localStorage.getItem(key)); }
    catch { return parsePreferences(null); }
  });
  const [storageError, setStorageError] = useState('');
  const fromStorage = useRef(prefs);

  useEffect(() => {
    if (prefs === fromStorage.current) return;
    try {
      localStorage.setItem(key, JSON.stringify(prefs));
      fromStorage.current = prefs;
      setStorageError('');
    } catch {
      setStorageError('浏览器无法保存偏好；本次会话仍可使用。');
    }
  }, [key, prefs]);

  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.storageArea === localStorage && (event.key === key || event.key === null)) {
        // A later write may already have superseded the queued event.
        const next = parsePreferences(localStorage.getItem(key));
        fromStorage.current = next;
        setPrefs(next);
        setStorageError('');
      }
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [key]);

  return <PreferencesContext.Provider value={{ prefs, setPrefs, storageError }}>{children}</PreferencesContext.Provider>;
}

export function usePortalPreferences() {
  const state = useContext(PreferencesContext);
  if (!state) throw new Error('Portal preferences require a signed-in workspace');
  return state;
}
