import {
  countWords,
  expandCollapsedDetailsInClone,
  extractSectionsFromContainer,
  normalizeText,
  stripNoiseElements,
} from './cleaner';
import type { PageSection } from './types';

const MAIN_CANDIDATE_SELECTORS = [
  'main',
  'article',
  '[role="main"]',
  '#main-content',
  '#main',
  '#content',
  '.main-content',
  '.article-content',
  '.post-content',
  '.product-details',
  '.product-page',
];

export interface FallbackExtraction {
  title: string;
  sections: PageSection[];
}

export function extractWithFallback(
  doc: Document,
  liveTextToId: Map<string, string>,
): FallbackExtraction | null {
  if (!doc.body) return null;

  const title =
    normalizeText(doc.querySelector('h1')?.textContent ?? '') ||
    normalizeText(doc.title || 'Untitled Page');

  // Pick the most content-rich semantic container
  let bestSource: Element = doc.body;
  let bestWordCount = 0;

  for (const selector of MAIN_CANDIDATE_SELECTORS) {
    const candidates = Array.from(doc.querySelectorAll(selector));
    for (const candidate of candidates) {
      const wc = countWords(candidate.textContent ?? '');
      if (wc > bestWordCount && wc >= 25) {
        bestWordCount = wc;
        bestSource = candidate;
      }
    }
  }

  const clone = bestSource.cloneNode(true) as Element;
  stripNoiseElements(clone);
  expandCollapsedDetailsInClone(clone);

  let sections = extractSectionsFromContainer(clone, title, liveTextToId);

  // Capture text from div-heavy React/Tailwind SPAs where cards use <div> instead of <p>
  const structuredWords = sections.reduce((sum, s) => sum + s.wordCount, 0);
  const containerWords = countWords(clone.textContent ?? '');

  if (structuredWords < 20 || (containerWords > structuredWords * 1.4 && containerWords - structuredWords >= 35)) {
    const existingSnippets = new Set(
      sections.map((s) => s.text.slice(0, 80).toLowerCase()),
    );
    const leafCandidates = Array.from(clone.querySelectorAll('div, section, article, button, a'));
    let nextOrder = sections.length;

    for (const el of leafCandidates) {
      // Only take near-leaf text blocks (no child block containers with lots of text)
      if (el.querySelector('p, ul, ol, table, blockquote, pre, dl, article, section')) continue;
      const childDivsWithText = Array.from(el.children).filter(
        (c) => countWords(c.textContent ?? '') >= 4,
      );
      if (childDivsWithText.length > 1) continue;

      const text = normalizeText(el.textContent ?? '');
      const wc = countWords(text);
      if (wc < 5 || wc > 250) continue;

      const key = text.slice(0, 80).toLowerCase();
      if (existingSnippets.has(key)) continue;
      // Skip if already a substring of an existing section
      const alreadyCovered = sections.some((s) => s.text.toLowerCase().includes(key));
      if (alreadyCovered) continue;

      existingSnippets.add(key);
      sections.push({
        id: liveTextToId.get(text.slice(0, 100).toLowerCase()) ?? `sec-fb-${nextOrder}`,
        heading: title,
        type: 'paragraph',
        text,
        wordCount: wc,
        order: nextOrder++,
      });
    }
  }

  // Final plain-text line fallback if still sparse
  const finalWords = sections.reduce((sum, s) => sum + s.wordCount, 0);
  if (finalWords < 20) {
    const rawText = normalizeText(clone.textContent ?? '');
    if (rawText.length >= 20) {
      const chunks = rawText
        .split(/\n+/)
        .map((line) => line.trim())
        .filter((line) => line.length >= 12);
      const fallbackSections: PageSection[] = chunks.map((text, idx) => ({
        id: liveTextToId.get(text.slice(0, 100).toLowerCase()) ?? `sec-fb-${idx}`,
        heading: title,
        type: 'paragraph',
        text,
        wordCount: countWords(text),
        order: idx,
      }));
      if (fallbackSections.length > 0) {
        sections = fallbackSections;
      }
    }
  }

  if (sections.length === 0) return null;

  return { title, sections };
}

