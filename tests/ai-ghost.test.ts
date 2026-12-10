import { test } from "node:test";
import { strictEqual } from "node:assert";
import { EditorState } from "@codemirror/state";
import { shouldTrigger, GhostCache, nextWord } from "../src/lib/ai/ghost.js";

function state(doc: string, pos?: number) {
    const s = EditorState.create({ doc });
    if (pos === undefined) return s;
    return s.update({ selection: { anchor: pos, head: pos } }).state;
}

test("shouldTrigger false when composing", () => {
    const doc = "a".repeat(30);
    strictEqual(shouldTrigger(state(doc, doc.length), true), false);
});

test("shouldTrigger false for short block", () => {
    strictEqual(shouldTrigger(state("short text", 10), false), false);
});

test("shouldTrigger false in code fence", () => {
    const doc = "```\n" + "a".repeat(30) + "\n```";
    // place at end of the long line
    const lines = doc.split("\n");
    const p = lines[0].length + 1 + lines[1].length;
    strictEqual(shouldTrigger(state(doc, p), false), false);
});

test("shouldTrigger false in table", () => {
    const doc = "| " + "a".repeat(30) + " | value |";
    strictEqual(shouldTrigger(state(doc, doc.length), false), false);
});

test("shouldTrigger false in front matter", () => {
    strictEqual(shouldTrigger(state("---\ntitle: " + "a".repeat(30), 5), false), false);
});

test("shouldTrigger true for long paragraph", () => {
    const doc = "a".repeat(30);
    strictEqual(shouldTrigger(state(doc, doc.length), false), true);
});

test("GhostCache advance shortens", () => {
    const c = new GhostCache();
    strictEqual(c.advance("hello world", "hello"), " world");
    strictEqual(c.advance("hello world", "nope"), null);
});

test("GhostCache eviction keeps size", () => {
    const c = new GhostCache(2);
    c.set("a", "1");
    c.set("b", "2");
    c.set("c", "3");
    strictEqual(c.get("a"), null);
    strictEqual(c.get("c"), "3");
});

test("nextWord CJK", () => {
    strictEqual(nextWord("你好世界 rest"), "你好");
});

test("nextWord includes leading whitespace", () => {
    strictEqual(nextWord("  hello world"), "  hello");
});
