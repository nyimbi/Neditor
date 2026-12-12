import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { parseCsv, zoteroCsvToCslJson } from "../src/lib/citations/zoteroCsv.js";
import { annotationsToNote, annotationNotePath } from "../src/lib/citations/annotations.js";

const HEADER =
  "Item Type,Author,Title,Publication Title,Publication Year,Date,DOI,Url,Pages,Volume,Issue,Publisher,Place,ISBN,ISSN,Key";

/** Quote a field the way a spreadsheet export does. */
function csvLine(values: string[]): string {
  return values
    .map((value) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value))
    .join(",");
}

test("quoted commas and newlines survive CSV parsing", () => {
  const csv = 'a,"b, with comma","line one\nline two"\n';
  deepStrictEqual(parseCsv(csv), [["a", "b, with comma", "line one\nline two"]]);
});

test("escaped quotes survive", () => {
  deepStrictEqual(parseCsv('"say ""hi""",x\n'), [['say "hi"', "x"]]);
});

test("item types map to CSL types", () => {
  const rows = [
    ["journalArticle", "Doe, Jane", "A journal article", "Journal", "2024"],
    ["book", "Doe, Jane", "A book", "", "2020"],
    ["bookSection", "Doe, Jane", "A chapter", "", "2021"],
    ["conferencePaper", "Doe, Jane", "A paper", "", "2022"],
    ["thesis", "Doe, Jane", "A thesis", "", "2023"],
    ["report", "Doe, Jane", "A report", "", "2024"],
    ["webpage", "Doe, Jane", "A page", "", "2025"],
    ["artifact", "Doe, Jane", "Something else", "", "2026"],
  ];
  const csv = [HEADER, ...rows.map((row) => csvLine([...row, "", "", "", "", "", "", "", "", "k"]))].join("\n");
  const items = zoteroCsvToCslJson(csv);
  deepStrictEqual(
    items.map((item) => item.type),
    ["article-journal", "book", "chapter", "paper-conference", "thesis", "report", "webpage", "artifact"],
  );
  strictEqual(items[0]["container-title"], "Journal");
  deepStrictEqual(items[0].author, [{ family: "Doe", given: "Jane" }]);
  deepStrictEqual(items[0].issued, { "date-parts": [[2024]] });
});

test("ids collide with a suffix", () => {
  const rows = [
    ["book", "Doe, Jane", "First", "", "2024"],
    ["book", "Doe, John", "Second", "", "2024"],
    ["book", "Doe, Ada", "Third", "", "2024"],
  ];
  const csv = [HEADER, ...rows.map((row) => csvLine([...row, "", "", "", "", "", "", "", "", "k"]))].join("\n");
  deepStrictEqual(
    zoteroCsvToCslJson(csv).map((item) => item.id),
    ["doe2024", "doe2024a", "doe2024b"],
  );
});

test("a multi-author field splits on semicolons", () => {
  const csv = [HEADER, csvLine(["book", "Doe, Jane; Smith, Ada", "Two authors", "", "2024", "", "", "", "", "", "", "", "", "", "", "k"])].join("\n");
  const [item] = zoteroCsvToCslJson(csv);
  deepStrictEqual(item.author, [
    { family: "Doe", given: "Jane" },
    { family: "Smith", given: "Ada" },
  ]);
});

const meta = { source: "Paper.pdf", path: "sources/paper.pdf", importedAt: "2026-05-01T00:00:00Z" };

test("a JSON annotation array becomes per-page sections", () => {
  const input = JSON.stringify([
    { text: "First highlight", comment: "Important", page: 3 },
    { annotationText: "Second highlight", annotationPageLabel: "1" },
    { text: "Another on page three", page: "3" },
  ]);
  const note = annotationsToNote(input, meta);
  strictEqual(note.startsWith("---\nsource: Paper.pdf\npath: sources/paper.pdf\nimportedAt: 2026-05-01T00:00:00Z\n---\n"), true);
  strictEqual(note.includes("## p. 1"), true);
  strictEqual(note.includes("## p. 3"), true);
  const page3 = note.split("## p. 3")[1];
  strictEqual(page3.includes("First highlight"), true);
  strictEqual(page3.includes("**Comment:** Important"), true);
  strictEqual(page3.includes("Another on page three"), true);
});

test("Markdown block quotes with page labels become sections", () => {
  const input = "> A quoted highlight\n> continues here\n(p. 4)\n\n> Another quote\n";
  const note = annotationsToNote(input, meta);
  strictEqual(note.includes("## p. 4"), true);
  strictEqual(note.includes("A quoted highlight continues here"), true);
  strictEqual(note.includes("Another quote"), true);
});

test("the note path is sources/<slug>.annotations.md", () => {
  strictEqual(annotationNotePath("paper"), "sources/paper.annotations.md");
});
