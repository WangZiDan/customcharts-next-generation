import type { VisualType } from '../../../shared/types.ts';
import { COMPONENT_TYPES } from './component-library.ts';
export interface ComponentPreferences { favorites: VisualType[]; recent: VisualType[] }
export const COMPONENT_PREFERENCES_EVENT = 'cc:component-preferences';
// Session-only fallback when this browser denies persistence; still isolated by account.
const volatile = new Map<string, ComponentPreferences>();
const copy = (prefs: ComponentPreferences) => ({favorites:[...prefs.favorites],recent:[...prefs.recent]});
const known = (value: unknown): value is VisualType => typeof value === 'string' && COMPONENT_TYPES.includes(value as VisualType);
const clean = (value: unknown, limit:number): VisualType[] => Array.isArray(value) ? [...new Set(value.filter(known))].slice(0,limit) : [];
export const componentPreferencesKey = (userId:string) => `cc:component-library:v1:${encodeURIComponent(userId)}`;
export function parseComponentPreferences(raw: string | null): ComponentPreferences {
  try {
    const value = raw && raw.length <= 16384 ? JSON.parse(raw) : null;
    return { favorites:clean(value?.favorites, COMPONENT_TYPES.length), recent:clean(value?.recent,12) };
  } catch { return { favorites:[],recent:[] }; }
}
export function readComponentPreferences(userId: string | undefined): ComponentPreferences {
  if (userId && volatile.has(userId)) return copy(volatile.get(userId)!);
  try { return parseComponentPreferences(userId ? localStorage.getItem(componentPreferencesKey(userId)) : null); }
  catch { return { favorites:[],recent:[] }; }
}
export function updateComponentPreference(userId: string | undefined, action:'favorite'|'insert', type:unknown): ComponentPreferences {
  const prefs=readComponentPreferences(userId);
  if (!userId || !known(type)) return prefs;
  if (action === 'favorite') prefs.favorites=prefs.favorites.includes(type) ? prefs.favorites.filter(t=>t!==type) : [...prefs.favorites,type];
  else prefs.recent=[type,...prefs.recent.filter(t=>t!==type)].slice(0,12);
  try { localStorage.setItem(componentPreferencesKey(userId),JSON.stringify(prefs)); volatile.delete(userId); }
  catch {
    if (volatile.size >= 32 && !volatile.has(userId)) volatile.delete(volatile.keys().next().value!);
    volatile.set(userId,copy(prefs));
  }
  const target = globalThis as typeof globalThis & { dispatchEvent?: (event: Event) => boolean };
  target.dispatchEvent?.(new Event(COMPONENT_PREFERENCES_EVENT));
  return prefs;
}
