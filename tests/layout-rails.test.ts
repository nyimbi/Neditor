import { test } from "node:test";
import { strictEqual } from "node:assert";
import {
  allDefaultRails,
  clampWidth,
  defaultRails,
  sideOf,
  showPanel,
} from "../src/lib/layout/rails.js";
import { applyPersistedUiPreferences, type UiPreferencesState } from "../src/lib/uiPreferences.js";
import type { PersistedWorkspace, SidebarPanel } from "../src/lib/workspacePersistence.js";

const PANELS: SidebarPanel[] = [
  "files", "outline", "diagnostics", "tables", "templates", "layout", "references",
  "exports", "versioning", "review", "help", "settings", "backlinks", "tasks",
  "daily-notes", "graph", "search", "ai",
];

test("every old panel id has a side", () => {
  for (const panel of PANELS) {
    const side = sideOf(panel);
    strictEqual(side === "left" || side === "right" || side === "menu", true, panel);
  }
  strictEqual(sideOf("files"), "left");
  strictEqual(sideOf("search"), "left");
  strictEqual(sideOf("ai"), "right");
  strictEqual(sideOf("tables"), "right");
  strictEqual(sideOf("settings"), "menu");
  strictEqual(sideOf("help"), "menu");
});

test("showPanel opens the right rail", () => {
  for (const panel of ["ai", "review", "exports", "tables"] as SidebarPanel[]) {
    const state = showPanel({ ...defaultRails("writer"), rightOpen: false }, panel);
    strictEqual(state.rightOpen, true, panel);
    strictEqual(state.rightPanel, panel);
  }
  const left = showPanel({ ...defaultRails("writer"), leftOpen: false }, "outline");
  strictEqual(left.leftOpen, true);
  strictEqual(left.leftPanel, "outline");
  const menu = showPanel(defaultRails("workbench"), "settings");
  strictEqual(menu.rightPanel, "ai");
  strictEqual(menu.leftPanel, "files");
});

test("widths clamp to 160..480", () => {
  strictEqual(clampWidth(10), 160);
  strictEqual(clampWidth(9999), 480);
  strictEqual(clampWidth(250.6), 251);
  strictEqual(clampWidth(Number.NaN), 160);
});

test("defaults follow the mode table", () => {
  strictEqual(defaultRails("writer").leftOpen, false);
  strictEqual(defaultRails("writer").rightOpen, false);
  strictEqual(defaultRails("pilot").leftOpen, true);
  strictEqual(defaultRails("pilot").rightOpen, false);
  strictEqual(defaultRails("workbench").leftOpen, true);
  strictEqual(defaultRails("workbench").rightOpen, true);
});

function currentPreferences(): UiPreferencesState {
  return {
    theme: "system",
    previewTheme: "match",
    toolbarDisplay: "both",
    toolbarTextSize: 10,
    toolbarCollapsedRows: [],
    editorPaneRatio: 0.5,
    splitSourcePanes: false,
    editorKeymapMode: "default",
    wordWrap: true,
    lineNumbers: true,
    codeFolding: true,
    highContrast: false,
    reducedMotion: false,
    autosave: false,
    autosaveDelayMs: 1500,
    autoSnapshot: false,
    snapshotIntervalMs: 300000,
    snapshotStorage: "app-data",
    editorFont: "Menlo",
    previewFont: "Inter",
    editorFontSize: 14,
    previewFontSize: 14,
    editorLineHeight: 1.55,
    previewLineHeight: 1.55,
    mode: "split",
    sidebar: "files",
    rails: allDefaultRails(),
  };
}

test("a saved sidebar migrates into the matching rail of each mode", () => {
  const updated = applyPersistedUiPreferences(currentPreferences(), {
    sidebar: "tables",
  } as PersistedWorkspace);
  strictEqual(updated.sidebar, "tables");
  for (const mode of ["writer", "pilot", "workbench"] as const) {
    strictEqual(updated.rails[mode].rightPanel, "tables", mode);
    strictEqual(updated.rails[mode].rightOpen, true, mode);
  }
});
