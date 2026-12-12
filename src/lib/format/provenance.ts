export interface FormatStyleLeaf {
  font?: string;
  sizePt?: number;
  lineHeight?: number;
  color?: string;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  align?: string;
}

export interface FormatProfileJson {
  version: number;
  name: string;
  page: { size: string; orientation: string; marginsMm: number[]; columns: number };
  styles: Record<string, FormatStyleLeaf>;
  brand: { name?: string; logo?: string; primary?: string; accent?: string };
  citations: { cslStyle?: string };
}

export interface FormatLeaf {
  /** The path into the profile, for example `["page", "size"]`. */
  path: string[];
  label: string;
  value: unknown;
}

export type LeafSource = "front matter" | "profile or default";

const STYLE_NAMES = [
  "body", "h1", "h2", "h3", "h4", "h5", "h6", "caption", "quote", "code", "table", "footnote",
];

const STYLE_PROPERTIES = [
  "font", "sizePt", "lineHeight", "color", "spaceBeforePt", "spaceAfterPt", "align",
] as const;

/** Every page and style leaf of a profile, in display order. */
export function formatLeaves(profile: FormatProfileJson): FormatLeaf[] {
  const leaves: FormatLeaf[] = [
    { path: ["page", "size"], label: "Page size", value: profile.page.size },
    { path: ["page", "orientation"], label: "Orientation", value: profile.page.orientation },
    { path: ["page", "marginsMm"], label: "Margins (mm)", value: profile.page.marginsMm.join(" ") },
    { path: ["page", "columns"], label: "Columns", value: profile.page.columns },
  ];
  for (const name of STYLE_NAMES) {
    const style = profile.styles[name] ?? {};
    for (const property of STYLE_PROPERTIES) {
      const value = style[property];
      if (value === undefined) continue;
      leaves.push({ path: ["styles", name, property], label: `${name} ${property}`, value });
    }
  }
  for (const property of ["name", "logo", "primary", "accent"] as const) {
    const value = profile.brand[property];
    if (value !== undefined) {
      leaves.push({ path: ["brand", property], label: `Brand ${property}`, value });
    }
  }
  if (profile.citations.cslStyle !== undefined) {
    leaves.push({ path: ["citations", "cslStyle"], label: "Citation style", value: profile.citations.cslStyle });
  }
  return leaves;
}

function present(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

function at(value: unknown, path: string[]): unknown {
  let current: unknown = value;
  for (const key of path) {
    if (typeof current !== "object" || current === null) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/**
 * Where a leaf's value comes from: `front matter` when the document's front
 * matter (or a legacy layout/brand key) overrides it, else `profile or
 * default`.
 */
export function leafSource(
  metadata: Record<string, unknown>,
  path: string[],
): LeafSource {
  if (present(at(metadata, ["format", ...path]))) return "front matter";
  const [group, key] = path;
  if (group === "page") {
    const legacy: Record<string, string[]> = {
      size: ["layout", "pageSize"],
      orientation: ["layout", "orientation"],
      marginsMm: ["layout", "margins"],
      columns: ["layout", "columns"],
    };
    if (legacy[key] && present(at(metadata, legacy[key]))) return "front matter";
  }
  if (group === "brand") {
    if (key === "primary" && present(at(metadata, ["brand", "color"]))) return "front matter";
    if (present(at(metadata, ["brand", key]))) return "front matter";
  }
  return "profile or default";
}
