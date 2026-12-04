import type { DocumentChunk } from '../chunking/types';
import { BM25Retriever } from './bm25';
import type { RetrievalEngine, SelectedContext } from './types';

export * from './types';
export { BM25Retriever } from './bm25';
export { tokenize } from './tokenizer';

/** Pages at or under this word count are sent in full context for maximum fidelity. */
export const FULL_CONTEXT_WORD_THRESHOLD = 1200;

/** Default budget when retrieving relevant chunks for longer pages (saves ~40-50% tokens). */
export const RETRIEVAL_MAX_WORDS = 1500;
export const RETRIEVAL_TOP_K = 6;

const GLOBAL_QUERY_PATTERN =
  /\b(summarize|summary|overview|key\s+points|key\s+takeaways|tldr|tl;dr|main\s+points|explain\s+simply|eli5|what\s+is\s+this\s+page\s+about)\b/i;

/**
 * Selects either the full page context (for shorter pages) or the most relevant chunks
 * via the configured RetrievalEngine (BM25 by default) for longer pages.
 */
export function selectContextForQuery(
  chunks: DocumentChunk[],
  query: string,
  options?: {
    engine?: RetrievalEngine;
    fullContextThreshold?: number;
    maxWords?: number;
    topK?: number;
    forceGlobalCoverage?: boolean;
  },
): SelectedContext {
  const totalWords = chunks.reduce((sum, c) => sum + c.wordCount, 0);
  const fullThreshold = options?.fullContextThreshold ?? FULL_CONTEXT_WORD_THRESHOLD;

  // Short-to-medium pages: send complete structured context
  if (totalWords <= fullThreshold || chunks.length <= 5) {
    return {
      mode: 'full',
      chunks,
      totalPageChunks: chunks.length,
      selectedWords: totalWords,
    };
  }

  const maxWords = options?.maxWords ?? RETRIEVAL_MAX_WORDS;
  const isGlobal = options?.forceGlobalCoverage || GLOBAL_QUERY_PATTERN.test(query);

  // For global summary requests on very long pages, evenly sample sections across the whole page
  // so summaries cover beginning, middle, and conclusion instead of only one section.
  if (isGlobal) {
    const selected: DocumentChunk[] = [];
    let words = 0;
    const step = Math.max(1, Math.floor(chunks.length / 10));
    const pickedIndices = new Set<number>();

    // Always include lead chunk
    if (chunks[0]) {
      selected.push(chunks[0]);
      words += chunks[0].wordCount;
      pickedIndices.add(0);
    }

    for (let i = step; i < chunks.length; i += step) {
      const c = chunks[i]!;
      if (pickedIndices.has(i)) continue;
      if (words + c.wordCount > maxWords && selected.length >= 4) break;
      selected.push(c);
      words += c.wordCount;
      pickedIndices.add(i);
    }

    // Include final chunk (often conclusion) if budget allows
    const lastIdx = chunks.length - 1;
    if (lastIdx > 0 && !pickedIndices.has(lastIdx)) {
      const last = chunks[lastIdx]!;
      if (words + last.wordCount <= maxWords + 250) {
        selected.push(last);
        words += last.wordCount;
      }
    }

    selected.sort((a, b) => a.index - b.index);
    return {
      mode: 'retrieved',
      chunks: selected,
      totalPageChunks: chunks.length,
      selectedWords: words,
    };
  }

  // Targeted question on a long page: run BM25 retrieval
  const engine = options?.engine ?? new BM25Retriever();
  engine.index(chunks);
  const hits = engine.search(query, {
    topK: options?.topK ?? RETRIEVAL_TOP_K,
    maxWords,
  });

  const selectedMap = new Map<string, DocumentChunk>();
  let selectedWords = 0;

  for (const hit of hits) {
    if (hit.score > 0 || selectedMap.size < 3) {
      selectedMap.set(hit.chunk.sourceId, hit.chunk);
      selectedWords += hit.chunk.wordCount;
    }
  }

  // Include intro chunk S1 for page framing if space permits
  const lead = chunks[0];
  if (lead && !selectedMap.has(lead.sourceId) && selectedWords + lead.wordCount <= maxWords + 250) {
    selectedMap.set(lead.sourceId, lead);
    selectedWords += lead.wordCount;
  }

  // Sort back into natural document order for coherent reading by the LLM
  const ordered = Array.from(selectedMap.values()).sort((a, b) => a.index - b.index);

  return {
    mode: 'retrieved',
    chunks: ordered,
    totalPageChunks: chunks.length,
    selectedWords,
  };
}

