import { EditorState } from "@codemirror/state";

const MIN_BLOCK_CHARS = 20;
const CACHE_SIZE = 20;

export function shouldTrigger(state: EditorState, composing: boolean): boolean {
    if (composing) return false;
    const selection = state.selection.main;
    if (!selection.empty) return false;

    const pos = selection.head;
    const line = state.doc.lineAt(pos);
    if (pos !== line.to) return false;

    const text = line.text;
    if (text.trim().length < MIN_BLOCK_CHARS) return false;

    // Not in a table row.
    if (/^\s*\|.*\|\s*$/.test(text)) return false;

    // Not inside a fenced code block.
    const lines = state.doc.toString().split("\n");
    const lineNo = line.number;
    let inCode = false;
    for (let i = 1; i < lineNo; i++) {
        if (/^```/.test(lines[i - 1].trim())) inCode = !inCode;
    }
    if (inCode) return false;

    // Not in front matter.
    if (lines.length > 0 && lines[0].trim() === "---") {
        let close = -1;
        for (let i = 1; i < lines.length; i++) {
            if (lines[i].trim() === "---") {
                close = i + 1;
                break;
            }
        }
        if (close === -1 || lineNo <= close) return false;
    }

    return true;
}

interface Pair {
    prefix: string;
    suggestion: string;
}

export class GhostCache {
    private pairs: Pair[] = [];

    constructor(private readonly size: number = CACHE_SIZE) {}

    get(prefix: string): string | null {
        const found = this.pairs.find((p) => p.prefix === prefix);
        return found ? found.suggestion : null;
    }

    set(prefix: string, suggestion: string): void {
        const idx = this.pairs.findIndex((p) => p.prefix === prefix);
        if (idx >= 0) this.pairs.splice(idx, 1);
        this.pairs.push({ prefix, suggestion });
        while (this.pairs.length > this.size) this.pairs.shift();
    }

    advance(suggestion: string, typed: string): string | null {
        if (!suggestion.startsWith(typed)) return null;
        return suggestion.slice(typed.length);
    }
}

export function nextWord(suggestion: string): string {
    const segmenter = new (Intl as any).Segmenter(undefined, { granularity: "word" });
    const segments = [...segmenter.segment(suggestion)];
    let end = 0;
    let found = false;
    for (const seg of segments) {
        end += seg.segment.length;
        if (seg.isWordLike) {
            found = true;
            break;
        }
    }
    if (!found) return suggestion;
    return suggestion.slice(0, end);
}
