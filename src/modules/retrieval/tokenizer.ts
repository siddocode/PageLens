const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'but', 'by', 'for', 'from',
  'has', 'have', 'had', 'he', 'her', 'his', 'how', 'i', 'if', 'in', 'into',
  'is', 'it', 'its', 'me', 'my', 'no', 'not', 'of', 'on', 'or', 'our',
  'she', 'so', 'that', 'the', 'their', 'them', 'then', 'there', 'these',
  'they', 'this', 'to', 'up', 'us', 'was', 'we', 'were', 'what', 'when',
  'where', 'which', 'who', 'why', 'will', 'with', 'you', 'your', 'about',
  'can', 'could', 'did', 'do', 'does', 'just', 'more', 'most', 'should',
  'some', 'than', 'very', 'would', 'page', 'article', 'website', 'tell',
  'explain', 'describe', 'give', 'please',
]);

/**
 * Lightweight suffix normalization for English terms so singular/plural and
 * common verb forms match cleanly in BM25 without external dependencies.
 */
function lightStem(token: string): string {
  if (token.length <= 3) return token;
  if (token.endsWith('ies') && token.length > 4) return `${token.slice(0, -3)}y`;
  if (token.endsWith('ing') && token.length > 5) return token.slice(0, -3);
  if (token.endsWith('ed') && token.length > 4) return token.slice(0, -2);
  if (token.endsWith('es') && token.length > 4) return token.slice(0, -2);
  if (token.endsWith('s') && !token.endsWith('ss') && token.length > 3) return token.slice(0, -1);
  return token;
}

export function tokenize(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[^a-z0-9\u00c0-\u024f]+/g, ' ')
    .trim();

  if (!raw) return [];

  const tokens: string[] = [];
  for (const part of raw.split(/\s+/)) {
    if (part.length < 2) continue;
    if (STOPWORDS.has(part)) continue;
    tokens.push(lightStem(part));
  }
  return tokens;
}

