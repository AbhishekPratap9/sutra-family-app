/** Splits long text at sentence or word boundaries to respect API limits. */
export function splitText(text: string, maxLength: number): string[] {
  const chunks: string[] = [];
  let rest = text.trim();
  while (rest.length > maxLength) {
    const window = rest.slice(0, maxLength + 1);
    // Sentence enders include the Devanagari danda.
    const sentence = Math.max(...[". ", "? ", "! ", "। ", "\n"].map((end) => window.lastIndexOf(end)));
    const space = window.lastIndexOf(" ");
    const cut = sentence > maxLength / 2 ? sentence + 1 : space > 0 ? space : maxLength;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}
