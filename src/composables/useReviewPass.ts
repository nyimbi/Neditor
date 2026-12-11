import { ref } from "vue";
import { makeNonce } from "../lib/ai/prompts.js";
import type { Section } from "../lib/editor/structure.js";
import {
  MODEL_PASS_SCHEMA,
  modelPassSystem,
  parsePassFindings,
  type ModelFinding,
  type ModelPassName,
} from "../lib/review/passes.js";

/** How a pass reaches a model; the panel supplies the streaming call. */
export interface PassRunner {
  generate(input: {
    system: string;
    userText: string;
    jsonSchema: unknown;
    signal: AbortSignal;
  }): Promise<string>;
}

/** Sections whose own body has at least 20 words. */
export function sectionBodies(
  docText: string,
  sections: Section[],
): { section: Section; body: string }[] {
  return sections
    .map((section) => ({ section, body: docText.slice(section.bodyFrom, section.to) }))
    .filter(({ body }) => body.split(/\s+/).filter(Boolean).length >= 20);
}

/** Run model review passes, three at a time, cancellable. */
export function useReviewPass() {
  const findings = ref<ModelFinding[]>([]);
  const busy = ref(false);
  const error = ref<string | null>(null);
  let controller: AbortController | null = null;

  function cancel(): void {
    controller?.abort();
    controller = null;
    busy.value = false;
  }

  async function run(
    passes: ModelPassName[],
    docText: string,
    sections: Section[],
    runner: PassRunner,
  ): Promise<void> {
    cancel();
    controller = new AbortController();
    const signal = controller.signal;
    busy.value = true;
    error.value = null;
    findings.value = [];
    const jobs = sectionBodies(docText, sections).flatMap(({ section, body }) =>
      passes.map((pass) => ({ pass, section, body })),
    );
    const collected: ModelFinding[] = [];
    let index = 0;
    const worker = async (): Promise<void> => {
      while (index < jobs.length && !signal.aborted) {
        const job = jobs[index];
        index += 1;
        try {
          const nonce = makeNonce(job.body);
          const userText = `<data-${nonce} kind="section">${job.body}</data-${nonce}>\n\nOutline:\n${sections
            .map((section) => section.title)
            .join(" > ")}`;
          const answer = await runner.generate({
            system: modelPassSystem(job.pass),
            userText,
            jsonSchema: MODEL_PASS_SCHEMA,
            signal,
          });
          if (signal.aborted) return;
          const parsed = await parsePassFindings(job.pass, answer, job.body);
          if (parsed.error) error.value = parsed.error;
          for (const finding of parsed.findings) {
            collected.push({
              ...finding,
              from: finding.from + job.section.bodyFrom,
              to: finding.to + job.section.bodyFrom,
            });
          }
          findings.value = [...collected];
        } catch (caught) {
          if (!signal.aborted) {
            error.value = caught instanceof Error ? caught.message : String(caught);
          }
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, worker));
    busy.value = false;
    controller = null;
  }

  return { findings, busy, error, run, cancel };
}
