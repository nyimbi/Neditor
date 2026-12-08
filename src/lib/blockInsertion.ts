/**
 * Where a block goes when inserted at `cursor`. Text above or inside the front
 * matter stops it being read, so those positions move to just after it.
 */
export function blockInsertion(text: string, cursor: number, block: string): { from: number; insert: string } {
  const frontMatter = /^---\n(?:[\s\S]*?\n)??(?:---|\.\.\.)(?=\n|$)/.exec(text);
  return { from: Math.max(cursor, frontMatter?.[0].length ?? 0), insert: `\n${block}\n` };
}
