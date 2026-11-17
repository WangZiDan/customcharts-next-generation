import type { BoardAction } from "./access.ts";
import type { User } from "./types.ts";

export const DISPLAY_ACTIONS = ["view", "design", "publish", "export"] as const;
export type DisplayAction = (typeof DISPLAY_ACTIONS)[number];
export const displayActions = (actions: BoardAction[]): DisplayAction[] =>
  DISPLAY_ACTIONS.filter((action) => actions.includes(action));

export interface AccountBoardAccess {
  reportId: string;
  name: string;
  publishedAt: string | null;
  revision: number;
  direct: DisplayAction[];
  inherited: DisplayAction[];
  effective: DisplayAction[];
  groupNames: string[];
  limited: boolean;
}
export interface AccountAccess {
  user: User;
  homeReportId: string | null;
  boards: AccountBoardAccess[];
}
export interface AccountAccessInput {
  changes: { reportId: string; revision: number; actions: DisplayAction[] }[];
  homeReportId?: string | null;
}
