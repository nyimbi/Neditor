/** Limits applied before SVG output is accepted. */
export const LIMITS = { bytes: 2_000_000, elements: 20_000 };

const VOID_ELEMENTS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta",
  "param", "source", "track", "wbr",
]);

/** From the first `<svg` to the last `</svg>`, or null. */
export function extractSvg(text: string): string | null {
  const start = text.indexOf("<svg");
  const end = text.lastIndexOf("</svg>");
  if (start < 0 || end < 0 || end < start) return null;
  return text.slice(start, end + "</svg>".length);
}

interface Token {
  name: string;
  raw: string;
}

/** Split an attribute string into tokens, respecting quotes. */
function attributeTokens(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    while (i < input.length && /\s/.test(input[i])) i += 1;
    if (i >= input.length) break;
    if (input[i] === "/") {
      i += 1;
      continue;
    }
    const nameStart = i;
    while (i < input.length && !/[\s=/>]/.test(input[i])) i += 1;
    const name = input.slice(nameStart, i);
    if (!name) {
      i += 1;
      continue;
    }
    while (i < input.length && /\s/.test(input[i])) i += 1;
    let raw = name;
    if (input[i] === "=") {
      i += 1;
      while (i < input.length && /\s/.test(input[i])) i += 1;
      const quote = input[i];
      if (quote === '"' || quote === "'") {
        const close = input.indexOf(quote, i + 1);
        const end = close < 0 ? input.length : close + 1;
        raw = `${name}=${input.slice(i, end)}`;
        i = end;
      } else {
        const valueStart = i;
        while (i < input.length && !/[\s>]/.test(input[i])) i += 1;
        raw = `${name}=${input.slice(valueStart, i)}`;
      }
    }
    tokens.push({ name: name.toLowerCase(), raw });
  }
  return tokens;
}

const START_TAG = /<([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;

/** Keep the first of a repeated attribute in every start tag. */
export function dedupeAttributes(svg: string): string {
  return svg.replace(START_TAG, (_whole, name: string, rest: string) => {
    const selfClosing = rest.trimEnd().endsWith("/");
    const attrs = attributeTokens(selfClosing ? rest.trimEnd().slice(0, -1) : rest);
    const seen = new Set<string>();
    const kept: string[] = [];
    for (const token of attrs) {
      if (seen.has(token.name)) continue;
      seen.add(token.name);
      kept.push(token.raw);
    }
    const tail = kept.length ? " " + kept.join(" ") : "";
    return `<${name}${tail}${selfClosing ? "/" : ""}>`;
  });
}

/** Drop a trailing incomplete tag, then close every open element. */
export function closeOpenTags(partial: string): string {
  let text = partial;
  const lastOpen = text.lastIndexOf("<");
  if (lastOpen >= 0 && text.indexOf(">", lastOpen) < 0) {
    text = text.slice(0, lastOpen);
  }
  const stack: string[] = [];
  for (const match of text.matchAll(/<\/?([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g)) {
    const name = match[1].toLowerCase();
    const closing = match[0].startsWith("</");
    if (closing) {
      const index = stack.lastIndexOf(name);
      if (index >= 0) stack.length = index;
    } else if (!VOID_ELEMENTS.has(name) && !match[2].trimEnd().endsWith("/")) {
      stack.push(name);
    }
  }
  return text + stack.reverse().map((name) => `</${name}>`).join("");
}

export interface LoopDetector {
  push(delta: string): boolean;
}

/** True once the same complete non-empty line has occurred `limit` times in a row. */
export function createLoopDetector(limit = 8): LoopDetector {
  let buffer = "";
  let lastLine: string | null = null;
  let streak = 0;
  return {
    push(delta: string): boolean {
      buffer += delta;
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (line.trim().length > 0) {
          if (line === lastLine) streak += 1;
          else {
            lastLine = line;
            streak = 1;
          }
          if (streak >= limit) return true;
        }
        newline = buffer.indexOf("\n");
      }
      return false;
    },
  };
}

/** The model draws on a 1024 square containing padding; crop to the drawing. */
export function cropViewBox(width: number, height: number): string {
  const scale = 1024 / Math.max(width, height);
  const x = (1024 - width * scale) / 2;
  const y = (1024 - height * scale) / 2;
  return `${x} ${y} ${width * scale} ${height * scale}`;
}
