import { countWords } from '../extraction/cleaner';
import type { ExtractedPage, PageSection } from '../extraction/types';
import type { ChunkingOptions, DocumentChunk } from './types';

const DEFAULT_TARGET_WORDS = 220;
const DEFAULT_MAX_WORDS = 320;

function splitLongText(text: string, maxWords: number): string[] {
  const words = countWords(text);
  if (words <= maxWords) return [text];

  // Split by sentence boundaries first
  const sentences = text.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [text];
  const parts: string[] = [];
  let current = '';
  let currentWords = 0;

  for (const sentence of sentences) {
    const s = sentence.trim();
    if (!s) continue;
    const sw = countWords(s);

    if (currentWords > 0 && currentWords + sw > maxWords) {
      parts.push(current.trim());
      current = s;
      currentWords = sw;
    } else {
      current = current ? `${current} ${s}` : s;
      currentWords += sw;
    }
  }

  if (current.trim()) {
    parts.push(current.trim());
  }

  // Fallback hard split if a single sentence has no punctuation and exceeds maxWords
  const finalParts: string[] = [];
  for (const part of parts) {
    if (countWords(part) <= maxWords) {
      finalParts.push(part);
    } else {
      const tokens = part.split(/\s+/);
      for (let i = 0; i < tokens.length; i += maxWords) {
        finalParts.push(tokens.slice(i, i + maxWords).join(' '));
      }
    }
  }

  return finalParts;
}

function makeExcerpt(text: string, maxLen = 160): string {
  const singleLine = text.replace(/\s+/g, ' ').trim();
  if (singleLine.length <= maxLen) return singleLine;
  return `${singleLine.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Splits an ExtractedPage into heading-aware DocumentChunks with deterministic S# source IDs.
 */
export function chunkExtractedPage(
  page: ExtractedPage,
  options?: ChunkingOptions,
): DocumentChunk[] {
  const targetWords = options?.targetWords ?? DEFAULT_TARGET_WORDS;
  const maxWords = options?.maxWords ?? DEFAULT_MAX_WORDS;

  // Filter out standalone heading sections when merging content, since every content
  // section already carries its nearest preceding heading.
  const contentSections: PageSection[] = page.sections.filter((s) => s.type !== 'heading');

  // If a page only has headings (rare), keep them
  const sourceSections = contentSections.length > 0 ? contentSections : page.sections;

  const chunks: DocumentChunk[] = [];
  let bufferTexts: string[] = [];
  let bufferIds: string[] = [];
  let bufferHeading = page.title || 'Overview';
  let bufferWords = 0;

  const flush = () => {
    if (bufferTexts.length === 0) return;
    const text = bufferTexts.join('\n\n').trim();
    if (!text) return;
    const index = chunks.length;
    chunks.push({
      sourceId: `S${index + 1}`,
      index,
      heading: bufferHeading,
      primarySectionId: bufferIds[0] ?? `sec-${index}`,
      sectionIds: [...bufferIds],
      text,
      excerpt: makeExcerpt(bufferTexts[0] ?? text),
      wordCount: countWords(text),
    });
    bufferTexts = [];
    bufferIds = [];
    bufferWords = 0;
  };

  for (const section of sourceSections) {
    const pieces = splitLongText(section.text, maxWords);

    for (const piece of pieces) {
      const pieceWords = countWords(piece);
      const headingChanged = bufferTexts.length > 0 && section.heading !== bufferHeading;
      const wouldExceedTarget = bufferWords > 0 && bufferWords + pieceWords > targetWords;

      if (headingChanged || wouldExceedTarget) {
        flush();
      }

      if (bufferTexts.length === 0) {
        bufferHeading = section.heading || page.title || 'Overview';
      }

      bufferTexts.push(piece);
      bufferIds.push(section.id);
      bufferWords += pieceWords;

      if (bufferWords >= targetWords) {
        flush();
      }
    }
  }

  flush();
  return chunks;
}

