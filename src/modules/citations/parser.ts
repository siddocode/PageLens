import type { DocumentChunk } from '../chunking/types';
import type { CitationRef } from './types';

/**
 * Matches citation tags like [S1], [S2], [S1, S3], [S1, S2, S4]
 */
const CITATION_BRACKET_RE = /\[((?:S\d+)(?:\s*,\s*S\d+)*)\]/g;

export function buildCitationMap(chunks: DocumentChunk[]): Map<string, CitationRef> {
  const map = new Map<string, CitationRef>();
  for (const chunk of chunks) {
    map.set(chunk.sourceId, {
      sourceId: chunk.sourceId,
      heading: chunk.heading,
      sectionId: chunk.primarySectionId,
      excerpt: chunk.excerpt,
    });
  }
  return map;
}

/**
 * Normalizes multi-citation brackets like [S1, S3] into [S1] [S3] and strips
 * any fabricated/invalid source IDs that were not actually provided in context.
 */
export function sanitizeAndExtractCitations(
  text: string,
  allowedChunks: DocumentChunk[],
): { cleanedText: string; citations: CitationRef[]; strippedInvalidIds: string[] } {
  const validMap = buildCitationMap(allowedChunks);
  const usedIds = new Set<string>();
  const citations: CitationRef[] = [];
  const strippedInvalidIds: string[] = [];

  const cleanedText = text.replace(CITATION_BRACKET_RE, (_fullMatch, inner: string) => {
    const ids = inner
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const kept: string[] = [];
    for (const id of ids) {
      const ref = validMap.get(id);
      if (ref) {
        kept.push(`[${id}]`);
        if (!usedIds.has(id)) {
          usedIds.add(id);
          citations.push(ref);
        }
      } else {
        strippedInvalidIds.push(id);
      }
    }

    return kept.join(' ');
  });

  return { cleanedText, citations, strippedInvalidIds };
}

