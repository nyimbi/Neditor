/** Split long text into speech-sized chunks on sentence boundaries. */
export function speechTextChunks(text: string, maxChars = 3200) {
  const sentences = text.match(/[^.!?]+[.!?]+|\S[\s\S]*$/g) || [text];
  const chunks: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    const next = [current, sentence.trim()].filter(Boolean).join(" ");
    if (next.length > maxChars && current) {
      chunks.push(current);
      current = sentence.trim();
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks.length ? chunks : [text];
}
