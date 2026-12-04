import { Readability } from '@mozilla/readability';
import {
  expandCollapsedDetailsInClone,
  extractSectionsFromContainer,
  normalizeText,
  stripNoiseElements,
} from './cleaner';
import type { PageSection } from './types';

export interface ReadabilityExtraction {
  title: string;
  byline?: string;
  excerpt?: string;
  siteName?: string;
  sections: PageSection[];
}

export function extractWithReadability(
  doc: Document,
  liveTextToId: Map<string, string>,
): ReadabilityExtraction | null {
  try {
    const clonedDoc = doc.cloneNode(true) as Document;

    // Remove obvious scripts/styles/hidden boilerplate and expand collapsed <details>/accordions
    if (clonedDoc.body) {
      stripNoiseElements(clonedDoc.body);
      expandCollapsedDetailsInClone(clonedDoc.body);
    }

    const reader = new Readability(clonedDoc, {
      charThreshold: 100,
      keepClasses: false,
    });

    const article = reader.parse();
    if (!article || !article.content) {
      return null;
    }

    const title = normalizeText(article.title || doc.title || 'Untitled Page');
    const container = doc.createElement('div');
    container.innerHTML = article.content;

    const sections = extractSectionsFromContainer(container, title, liveTextToId);
    if (sections.length === 0) {
      // Fallback to splitting textContent into paragraphs if HTML had no block tags
      const plain = normalizeText(article.textContent ?? '');
      if (!plain) return null;
      const paragraphs = plain
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter((p) => p.length > 0);
      paragraphs.forEach((p, idx) => {
        sections.push({
          id: liveTextToId.get(p.slice(0, 100).toLowerCase()) ?? `sec-r-${idx}`,
          heading: title,
          type: 'paragraph',
          text: p,
          wordCount: p.split(/\s+/).filter(Boolean).length,
          order: idx,
        });
      });
    }

    return {
      title,
      byline: article.byline ? normalizeText(article.byline) : undefined,
      excerpt: article.excerpt ? normalizeText(article.excerpt) : undefined,
      siteName: article.siteName ? normalizeText(article.siteName) : undefined,
      sections,
    };
  } catch {
    return null;
  }
}

