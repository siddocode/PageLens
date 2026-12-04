import { describe, expect, it } from 'vitest';
import type { DocumentChunk } from '../modules/chunking/types';
import { sanitizeAndExtractCitations } from '../modules/citations/parser';

const SAMPLE_CHUNKS: DocumentChunk[] = [
  {
    sourceId: 'S1',
    index: 0,
    heading: 'Introduction',
    primarySectionId: 'sec-0',
    sectionIds: ['sec-0'],
    text: 'PageLens extracts readable content locally.',
    excerpt: 'PageLens extracts readable content locally.',
    wordCount: 5,
  },
  {
    sourceId: 'S2',
    index: 1,
    heading: 'Pricing & Privacy',
    primarySectionId: 'sec-3',
    sectionIds: ['sec-3'],
    text: 'Users bring their own Gemini API key.',
    excerpt: 'Users bring their own Gemini API key.',
    wordCount: 7,
  },
];

describe('Citation validation & anti-fabrication', () => {
  it('extracts valid citations and expands grouped brackets [S1, S2]', () => {
    const result = sanitizeAndExtractCitations(
      'It runs locally [S1] and uses BYOK [S1, S2].',
      SAMPLE_CHUNKS,
    );

    expect(result.cleanedText).toBe('It runs locally [S1] and uses BYOK [S1] [S2].');
    expect(result.citations.map((c) => c.sourceId)).toEqual(['S1', 'S2']);
    expect(result.citations[1]!.heading).toBe('Pricing & Privacy');
    expect(result.citations[1]!.sectionId).toBe('sec-3');
    expect(result.strippedInvalidIds).toEqual([]);
  });

  it('strips fabricated or out-of-range citation IDs so fake references never appear', () => {
    const result = sanitizeAndExtractCitations(
      'Valid claim [S1] and fabricated claim [S99] plus mixed [S2, S42].',
      SAMPLE_CHUNKS,
    );

    expect(result.cleanedText).toBe('Valid claim [S1] and fabricated claim  plus mixed [S2].');
    expect(result.citations.map((c) => c.sourceId)).toEqual(['S1', 'S2']);
    expect(result.strippedInvalidIds).toEqual(['S99', 'S42']);
  });
});

