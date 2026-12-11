import { Compartment, type Extension } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import type { EditorView } from "@codemirror/view";
import { buildCodeLanguages } from "../languageMapping.js";
import { markdownExtensionsFor, type EditorDialect } from "./dialectExtensions.js";

const dialectCompartment = new Compartment();

/** The Markdown language configured for a dialect. */
export function markdownForDialect(dialect: EditorDialect): Extension {
  return dialectCompartment.of(
    markdown({
      codeLanguages: buildCodeLanguages(),
      extensions: markdownExtensionsFor(dialect),
    }),
  );
}

/** Reconfigure the editor's Markdown language, only on a real change. */
export function reconfigureDialect(view: EditorView | null, dialect: EditorDialect): void {
  view?.dispatch({
    effects: dialectCompartment.reconfigure(
      markdown({
        codeLanguages: buildCodeLanguages(),
        extensions: markdownExtensionsFor(dialect),
      }),
    ),
  });
}

/** The dialect from compiled front matter metadata. */
export function dialectFromMetadata(metadata: unknown): EditorDialect {
  const value = (metadata as { dialect?: unknown } | undefined)?.dialect;
  return value === "commonmark" || value === "gfm" ? value : "neditor";
}
