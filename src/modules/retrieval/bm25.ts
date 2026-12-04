import type { DocumentChunk } from '../chunking/types';
import { tokenize } from './tokenizer';
import type { RetrievalEngine, RetrievalOptions, RetrievedChunk } from './types';

interface IndexedDoc {
  chunk: DocumentChunk;
  termFreqs: Map<string, number>;
  headingTerms: Set<string>;
  length: number;
  lowerText: string;
}

/**
 * Lightweight BM25Okapi retriever with heading boost and exact-phrase bonus.
 * Designed behind RetrievalEngine so semantic/embedding retrieval can be added later.
 */
export class BM25Retriever implements RetrievalEngine {
  readonly name = 'bm25';
  private readonly k1 = 1.5;
  private readonly b = 0.75;
  private readonly headingBoost = 2.0;

  private docs: IndexedDoc[] = [];
  private docFreq = new Map<string, number>();
  private avgDocLen = 1;

  index(chunks: DocumentChunk[]): void {
    this.docs = [];
    this.docFreq.clear();

    let totalLen = 0;

    for (const chunk of chunks) {
      const bodyTokens = tokenize(chunk.text);
      const headingTokens = tokenize(chunk.heading);
      const allTokens = [...bodyTokens, ...headingTokens];

      const termFreqs = new Map<string, number>();
      for (const token of allTokens) {
        termFreqs.set(token, (termFreqs.get(token) ?? 0) + 1);
      }

      for (const term of termFreqs.keys()) {
        this.docFreq.set(term, (this.docFreq.get(term) ?? 0) + 1);
      }

      totalLen += allTokens.length;
      this.docs.push({
        chunk,
        termFreqs,
        headingTerms: new Set(headingTokens),
        length: Math.max(1, allTokens.length),
        lowerText: `${chunk.heading} ${chunk.text}`.toLowerCase(),
      });
    }

    this.avgDocLen = this.docs.length > 0 ? Math.max(1, totalLen / this.docs.length) : 1;
  }

  search(query: string, options?: RetrievalOptions): RetrievedChunk[] {
    if (this.docs.length === 0) return [];

    const topK = options?.topK ?? 8;
    const queryTokens = tokenize(query);
    const normalizedQuery = query.toLowerCase().trim();

    if (queryTokens.length === 0) {
      return this.docs.slice(0, topK).map((d) => ({ chunk: d.chunk, score: 0 }));
    }

    const N = this.docs.length;
    const scored: RetrievedChunk[] = [];

    for (const doc of this.docs) {
      let score = 0;

      for (const term of queryTokens) {
        const tf = doc.termFreqs.get(term) ?? 0;
        if (tf === 0) continue;

        const df = this.docFreq.get(term) ?? 0;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        const numerator = tf * (this.k1 + 1);
        const denominator = tf + this.k1 * (1 - this.b + (this.b * doc.length) / this.avgDocLen);

        let termScore = idf * (numerator / denominator);
        if (doc.headingTerms.has(term)) {
          termScore *= this.headingBoost;
        }
        score += termScore;
      }

      // Small exact phrase boost when the user searches for a specific term or quote
      if (normalizedQuery.length >= 6 && doc.lowerText.includes(normalizedQuery)) {
        score += 2.5;
      }

      scored.push({ chunk: doc.chunk, score });
    }

    scored.sort((a, b) => b.score - a.score || a.chunk.index - b.chunk.index);

    if (options?.maxWords) {
      const bounded: RetrievedChunk[] = [];
      let words = 0;
      for (const item of scored) {
        if (bounded.length >= topK) break;
        if (bounded.length > 0 && words + item.chunk.wordCount > options.maxWords) continue;
        bounded.push(item);
        words += item.chunk.wordCount;
      }
      return bounded;
    }

    return scored.slice(0, topK);
  }
}

