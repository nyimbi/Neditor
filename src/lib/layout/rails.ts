import type { SidebarPanel } from "../workspacePersistence.js";

export type Side = "left" | "right";
export type UiMode = "writer" | "pilot" | "workbench";

export const LEFT_PRIMARY: SidebarPanel[] = ["files", "outline", "search"];
export const LEFT_MORE: SidebarPanel[] = [
  "backlinks",
  "tasks",
  "daily-notes",
  "templates",
];
export const RIGHT_PRIMARY: SidebarPanel[] = [
  "ai",
  "review",
  "diagnostics",
  "references",
  "exports",
];
export const RIGHT_MORE: SidebarPanel[] = ["versioning", "layout", "tables"];

/** Which rail a panel lives in; `menu` panels are in the top bar menu. */
export function sideOf(panel: SidebarPanel): Side | "menu" {
  if (LEFT_PRIMARY.includes(panel) || LEFT_MORE.includes(panel)) return "left";
  if (RIGHT_PRIMARY.includes(panel) || RIGHT_MORE.includes(panel)) return "right";
  return "menu";
}

export interface RailState {
  leftOpen: boolean;
  rightOpen: boolean;
  leftPanel: SidebarPanel;
  rightPanel: SidebarPanel;
  leftWidth: number;
  rightWidth: number;
}

export const RAIL_MIN_WIDTH = 160;
export const RAIL_MAX_WIDTH = 480;

/** Clamp a rail width to 160..480 pixels. */
export function clampWidth(width: number): number {
  if (!Number.isFinite(width)) return RAIL_MIN_WIDTH;
  return Math.min(RAIL_MAX_WIDTH, Math.max(RAIL_MIN_WIDTH, Math.round(width)));
}

/** The rails each mode starts with: writer closed, pilot left only, workbench both. */
export function defaultRails(mode: UiMode): RailState {
  const base: RailState = {
    leftOpen: mode !== "writer",
    rightOpen: mode === "workbench",
    leftPanel: "files",
    rightPanel: "ai",
    leftWidth: 240,
    rightWidth: 320,
  };
  return base;
}

/** Show a panel and open its rail; menu panels leave the rails alone. */
export function showPanel(state: RailState, panel: SidebarPanel): RailState {
  const side = sideOf(panel);
  if (side === "left") return { ...state, leftOpen: true, leftPanel: panel };
  if (side === "right") return { ...state, rightOpen: true, rightPanel: panel };
  return state;
}

/** The rails for every mode. */
export function allDefaultRails(): Record<UiMode, RailState> {
  return {
    writer: defaultRails("writer"),
    pilot: defaultRails("pilot"),
    workbench: defaultRails("workbench"),
  };
}
