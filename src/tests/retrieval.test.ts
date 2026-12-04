import { describe, expect, it } from 'vitest';
import { chunkExtractedPage } from '../modules/chunking/chunker';
import type { ExtractedPage } from '../modules/extraction/types';
import { BM25Retriever, selectContextForQuery } from '../modules/retrieval';

function buildSyntheticPage(sectionCount: number, wordsPerSection = 120): ExtractedPage {
  const sections = Array.from({ length: sectionCount }, (_, i) => {
    const heading =
      i === 4
        ? 'Battery Life and Charging Speed'
        : i === 12
          ? 'Privacy and Encryption Architecture'
          : `General Section ${i + 1}`;

    const specialTerms =
      i === 4
        ? 'The device delivers 38 hours of continuous battery life and supports 65W USB-C PD fast charging. '
        : i === 12
          ? 'All local records use AES-256 encryption and never leave the device without explicit user consent. '
          : '';

    const filler = `Standard informational content for section number ${i + 1} covering routine background details. `.repeat(
      Math.max(1, Math.floor(wordsPerSection / 12)),
    );

    const text = `${specialTerms}${filler}`.trim();
    return {
      id: `sec-${i}`,
      heading,
      type: 'paragraph' as const,
      text,
      wordCount: text.split(/\s+/).length,
      order: i,
    };
  });

  const fullText = sections.map((s) => s.text).join('\n\n');
  return {
    url: 'https://example.com/guide',
    domain: 'example.com',
    title: 'Comprehensive Product Guide',
    extractedAt: Date.now(),
    method: 'readability',
    wordCount: fullText.split(/\s+/).length,
    charCount: fullText.length,
    headings: sections.map((s) => s.heading),
    sections,
    fullText,
  };
}

describe('Chunking and BM25 Retrieval', () => {
  it('assigns deterministic S1..Sn source IDs and preserves heading + DOM section IDs', () => {
    const page = buildSyntheticPage(6, 100);
    const chunks = chunkExtractedPage(page);

    expect(chunks.length).toBe(6);
    expect(chunks[0]!.sourceId).toBe('S1');
    expect(chunks[4]!.sourceId).toBe('S5');
    expect(chunks[4]!.heading).toBe('Battery Life and Charging Speed');
    expect(chunks[4]!.primarySectionId).toBe('sec-4');
  });

  it('uses full-context mode for shorter pages', () => {
    const shortPage = buildSyntheticPage(5, 100);
    const chunks = chunkExtractedPage(shortPage);

    const context = selectContextForQuery(chunks, 'What is the battery life?');
    expect(context.mode).toBe('full');
    expect(context.chunks.length).toBe(chunks.length);
  });

  it('uses BM25 retrieval on long pages and ranks the exact relevant chunk first', () => {
    const longPage = buildSyntheticPage(22, 140);
    const chunks = chunkExtractedPage(longPage);

    const retriever = new BM25Retriever();
    retriever.index(chunks);

    const batteryHits = retriever.search('How fast is USB-C charging and battery life?', { topK: 3 });
    expect(batteryHits[0]!.chunk.heading).toBe('Battery Life and Charging Speed');

    const privacyHits = retriever.search('What AES-256 encryption does it use?', { topK: 3 });
    expect(privacyHits[0]!.chunk.heading).toBe('Privacy and Encryption Architecture');

    const selected = selectContextForQuery(chunks, 'What AES-256 encryption does it use?');
    expect(selected.mode).toBe('retrieved');
    expect(selected.chunks.length).toBeLessThan(chunks.length);
    expect(selected.chunks.some((c) => c.heading === 'Privacy and Encryption Architecture')).toBe(
      true,
    );
  });

  it('samples across the full document for global summary requests on long pages', () => {
    const longPage = buildSyntheticPage(24, 150);
    const chunks = chunkExtractedPage(longPage);

    const selected = selectContextForQuery(chunks, 'Summarize this page', {
      forceGlobalCoverage: true,
    });

    expect(selected.mode).toBe('retrieved');
    expect(selected.chunks[0]!.index).toBe(0);
    expect(selected.chunks[selected.chunks.length - 1]!.index).toBeGreaterThan(10);
  });
});

