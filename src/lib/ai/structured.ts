/** Append a JSON-schema instruction to a prompt. Callers also pass the
 *  schema as the provider `format` parameter; describing it in the prompt
 *  covers providers and models that do not honour `format`. */
export function structuredPrompt(prompt: string, schema: unknown): string {
  return `${prompt}\n\nRespond with JSON matching this schema:\n\`\`\`json\n${JSON.stringify(schema, null, 2)}\n\`\`\``;
}

function stripOneFence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith("```")) return trimmed;
  const firstNewline = trimmed.indexOf("\n");
  if (firstNewline < 0) return trimmed;
  const rest = trimmed.slice(firstNewline + 1);
  const closing = rest.lastIndexOf("```");
  if (closing < 0) return rest.trim();
  return rest.slice(0, closing).trim();
}

/**
 * Parse `text` as JSON (after stripping at most one code fence) and run the
 * caller's validator. Throws the JSON parse error or the validator's error
 * so callers can send exactly one repair turn with that message.
 */
export function parseStructured<T>(text: string, validate: (value: unknown) => T): T {
  const stripped = stripOneFence(text);
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripped);
  } catch (error) {
    throw new Error(`Response was not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  return validate(parsed);
}

/**
 * Generate structured output with one repair turn: run `initial`, and on a
 * parse or validation failure call `repair` once with the validator message,
 * then parse that response. A second failure throws.
 */
export async function generateStructured<T>(
  initial: () => Promise<string>,
  repair: (validatorMessage: string) => Promise<string>,
  validate: (value: unknown) => T,
): Promise<T> {
  try {
    return parseStructured(await initial(), validate);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return parseStructured(await repair(message), validate);
  }
}
