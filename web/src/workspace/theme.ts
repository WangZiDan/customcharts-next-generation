/** Browser preference only. Never writes a report's saved theme or business colors. */
export type WorkspaceThemePreference = 'light' | 'dark' | 'system';
export const WORKSPACE_THEME_KEY = 'cc:workspace-theme';
export function parseWorkspaceTheme(value: string | null): WorkspaceThemePreference {
  return value === 'light' || value === 'dark' ? value : 'system';
}
export function resolveWorkspaceTheme(preference: WorkspaceThemePreference, systemDark: boolean): 'light' | 'dark' {
  return preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;
}
