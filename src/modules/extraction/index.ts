import {
  countWords,
  normalizeText,
  tagLiveDomElements,
  waitForDynamicContent,
} from './cleaner';
import { contactSections, extractContacts } from './contacts';
import { extractWithFallback } from './fallback';
import { extractWithReadability } from './readability';
import { detectPageTheme } from './theme';
import type { ExtractedPage, ExtractionErrorCode, PageSection, PageTheme } from './types';

export type ExtractPageOutcome =
  | { ok: true; page: ExtractedPage }
  | { ok: false; error: string; code: ExtractionErrorCode; pageTheme?: PageTheme };

function parseDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'unknown';
  }
}

function buildFullText(sections: PageSection[]): string {
  return sections
    .map((s) => (s.type === 'heading' ? `\n## ${s.text}` : s.text))
    .join('\n\n')
    .trim();
}

function extractHeadings(sections: PageSection[]): string[] {
  const seen = new Set<string>();
  const headings: string[] = [];
  for (const s of sections) {
    if (s.type === 'heading' && !seen.has(s.text)) {
      seen.add(s.text);
      headings.push(s.text);
    }
  }
  return headings;
}

/**
 * Extracts clean, structured content from a DOM Document.
 * Uses Mozilla Readability as primary extractor and falls back to semantic DOM heuristics.
 */
export async function extractPageFromDocument(
  doc: Document,
  url: string,
  options?: { waitForDynamic?: boolean },
): Promise<ExtractPageOutcome> {
  if (!doc || !doc.body) {
    return {
      ok: false,
      code: 'EMPTY_CONTENT',
      error: 'This page does not have a readable document body.',
    };
  }

  if (options?.waitForDynamic !== false) {
    await waitForDynamicContent(doc, 600);
  }

  const liveTextToId = tagLiveDomElements(doc);
  const contacts = extractContacts(doc);
  const pageTheme = detectPageTheme(doc);
  const readability = extractWithReadability(doc, liveTextToId);
  const readabilityWords = readability
    ? readability.sections.reduce((sum, s) => sum + s.wordCount, 0)
    : 0;

  // For rich articles (>= 220 words), Readability is ideal and avoids sidebar/boilerplate noise.
  if (readability && readabilityWords >= 220) {
    const fullText = buildFullText(readability.sections);
    return {
      ok: true,
      page: {
        url,
        contacts,
        domain: parseDomain(url),
        title: readability.title,
        byline: readability.byline,
        excerpt: readability.excerpt,
        siteName: readability.siteName,
        pageTheme,
        extractedAt: Date.now(),
        method: 'readability',
        wordCount: countWords(fullText),
        charCount: fullText.length,
        headings: extractHeadings(readability.sections),
        sections: readability.sections,
        fullText,
      },
    };
  }

  // On shorter or non-article pages (portfolios, accordions, e-commerce, SPAs),
  // compare Readability against semantic fallback so sibling sections aren't dropped.
  const fallback = extractWithFallback(doc, liveTextToId);
  const fallbackWords = fallback
    ? fallback.sections.reduce((sum, s) => sum + s.wordCount, 0)
    : 0;

  const preferFallback =
    fallback &&
    (readabilityWords < 35 || fallbackWords > Math.round(readabilityWords * 1.25));

  const chosen = preferFallback
    ? {
        method: 'fallback' as const,
        title: fallback.title,
        sections: fallback.sections,
        byline: undefined,
        excerpt: undefined,
        siteName: undefined,
      }
    : readability
      ? {
          method: 'readability' as const,
          title: readability.title,
          sections: readability.sections,
          byline: readability.byline,
          excerpt: readability.excerpt,
          siteName: readability.siteName,
        }
      : fallback
        ? {
            method: 'fallback' as const,
            title: fallback.title,
            sections: fallback.sections,
            byline: undefined,
            excerpt: undefined,
            siteName: undefined,
          }
        : null;

  if (contacts.length && (!chosen || chosen.sections.reduce((n, s) => n + s.wordCount, 0) < 8)) {
    const sections = contactSections(contacts);
    const fullText = buildFullText(sections);
    return {
      ok: true,
      page: {
        url, domain: parseDomain(url), title: doc.title || 'Contacts', contacts,
        pageTheme, extractedAt: Date.now(), method: 'fallback', sections,
        fullText, wordCount: countWords(fullText), charCount: fullText.length, headings: [],
      },
    };
  }

  if (!chosen || chosen.sections.length === 0) {
    return {
      ok: false,
      code: 'EMPTY_CONTENT',
      error: 'No readable text content could be extracted from this page.',
      pageTheme,
    };
  }

  const fullText = buildFullText(chosen.sections);
  const totalWords = countWords(fullText);

  if (totalWords < 8) {
    return {
      ok: false,
      code: 'EMPTY_CONTENT',
      error:
        'This page has too little readable text (it may be an image-only page, canvas app, or login wall).',
      pageTheme,
    };
  }

  return {
    ok: true,
    page: {
      url,
      domain: parseDomain(url),
      contacts,
      title: normalizeText(chosen.title || doc.title || 'Untitled Page'),
      byline: chosen.byline,
      excerpt: chosen.excerpt,
      siteName: chosen.siteName,
      pageTheme,
      extractedAt: Date.now(),
      method: chosen.method,
      wordCount: totalWords,
      charCount: fullText.length,
      headings: extractHeadings(chosen.sections),
      sections: chosen.sections,
      fullText,
    },
  };
}

