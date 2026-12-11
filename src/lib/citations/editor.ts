// Citation autocomplete and the insert.citation command.
import { acceptCompletion, autocompletion, completionStatus, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { keymap } from "@codemirror/view";
import { registerCommand } from "../commands/registry.js";
import { citationReferenceSnippet } from "../bibliographyManager.js";
import type { CitationEntry } from "./rank.js";
import { rankEntries } from "./rank.js";

/** `[@` or `; @` inside a bracket offers bibliography keys. */
export function citationCompletion(entries: () => CitationEntry[]) {
  return [
    autocompletion({
      // The default keymap binds Escape at highest precedence, which steals
      // Vim's mode switch while a query is pending.
      defaultKeymap: false,
      override: [
      (context: CompletionContext): CompletionResult | null => {
        const before = context.matchBefore(/\[[^\]]*@[\w:.-]*/);
        if (!before) return null;
        const at = before.text.lastIndexOf("@");
        const query = before.text.slice(at + 1);
        const options = rankEntries(query, entries()).map((entry) => ({
          label: entry.key,
          detail: entry.title,
          apply: citationReferenceSnippet(entry.key),
        }));
        if (options.length === 0) return null;
        return { from: before.from + at + 1, options };
        },
      ],
    }),
    keymap.of([
      {
        key: "Enter",
        run: (view) => (completionStatus(view.state) === "active" ? acceptCompletion(view) : false),
      },
    ]),
  ];
}

/** Register the command that opens the picker. Returns its disposer. */
export function registerCitationCommands(open: () => void): () => void {
  return registerCommand({
    id: "insert.citation",
    title: "Insert citation",
    category: "Insert",
    keywords: ["citation", "reference", "bib"],
    enabled: () => true,
    run: () => open(),
  });
}
