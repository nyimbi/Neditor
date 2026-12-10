import { indentMore } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
import { markdownListContinuation } from "../markdownEditing.js";

/** Enter in a Markdown list continues it, or exits it on an empty item. */
export function continueMarkdownList(view: EditorView): boolean {
  const selection = view.state.selection.main;
  if (!selection.empty) return false;
  const line = view.state.doc.lineAt(selection.head);
  const beforeCursor = line.text.slice(0, selection.head - line.from);
  const continuation = markdownListContinuation(beforeCursor);
  if (!continuation) return false;

  if (continuation.kind === "exit") {
    view.dispatch({
      changes: {
        from: line.from + continuation.fromColumn,
        to: selection.head,
        insert: continuation.replacement,
      },
      selection: { anchor: line.from + continuation.fromColumn + continuation.replacement.length },
      scrollIntoView: true,
    });
    return true;
  }

  view.dispatch({
    changes: { from: selection.head, insert: continuation.insert },
    selection: { anchor: selection.head + continuation.insert.length },
    scrollIntoView: true,
  });
  return true;
}

/** Tab inside a Markdown list item indents it; elsewhere it falls through. */
export function indentMarkdownList(view: EditorView): boolean {
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  if (!/^\s*([-*+]|\d+[.)])\s/.test(line.text)) return false;
  return indentMore(view);
}
