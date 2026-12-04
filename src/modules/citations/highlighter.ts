import { normalizeText, PAGELENS_ATTR } from '../extraction/cleaner';
import type { HighlightResult } from '../messaging/protocol';

const STYLE_ELEMENT_ID = 'pagelens-highlight-style';
const HIGHLIGHT_CLASS = 'pagelens-citation-highlight';

function ensureHighlightStyles(doc: Document): void {
  if (doc.getElementById(STYLE_ELEMENT_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    @keyframes pagelensPulse {
      0% {
        background-color: rgba(250, 204, 21, 0.32);
        outline: 2px solid rgba(234, 179, 8, 0.85);
        outline-offset: 4px;
        border-radius: 4px;
      }
      70% {
        background-color: rgba(250, 204, 21, 0.16);
        outline: 2px solid rgba(234, 179, 8, 0.4);
        outline-offset: 4px;
        border-radius: 4px;
      }
      100% {
        background-color: transparent;
        outline: 2px solid transparent;
        outline-offset: 4px;
      }
    }
    .${HIGHLIGHT_CLASS} {
      animation: pagelensPulse 3.5s ease-out forwards !important;
      scroll-margin-top: 110px;
    }
  `;
  (doc.head || doc.documentElement).appendChild(style);
}

/**
 * Strips footnote markers like [1], [2], punctuation, and extra spaces for resilient matching
 * on sites like Wikipedia where live DOM paragraphs contain inline citation superscripts.
 */
function stripForMatch(text: string): string {
  return normalizeText(text)
    .replace(/\[\d+\]/g, ' ')
    .replace(/[^a-z0-9\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function findByTextFallback(doc: Document, quote?: string): Element | null {
  if (!quote) return null;
  const cleanQuote = stripForMatch(quote);
  if (cleanQuote.length < 8) return null;

  const quoteWords = cleanQuote.split(' ').filter((w) => w.length >= 3);
  if (quoteWords.length === 0) return null;

  const shortNeedle = cleanQuote.slice(0, 48);
  const candidates = doc.querySelectorAll(
    'p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, table, dd, dt',
  );

  let bestEl: Element | null = null;
  let bestScore = 0;

  for (const el of candidates) {
    const cleanEl = stripForMatch(el.textContent ?? '');
    if (cleanEl.length < 10) continue;

    // Fast exact normalized prefix match
    if (cleanEl.includes(shortNeedle)) {
      return el;
    }

    // Word-overlap fallback (handles Readability reformatting or inline Wikipedia footnotes)
    const elWordSet = new Set(cleanEl.split(' '));
    let matches = 0;
    for (const w of quoteWords) {
      if (elWordSet.has(w)) matches++;
    }
    const ratio = matches / quoteWords.length;
    if (ratio > bestScore && ratio >= 0.55) {
      bestScore = ratio;
      bestEl = el;
    }
  }

  return bestEl;
}

export function highlightSectionInDocument(
  doc: Document,
  sectionId: string,
  quote?: string,
): HighlightResult {
  let target: Element | null = null;

  if (sectionId) {
    const escaped =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(sectionId)
        : sectionId.replace(/"/g, '\\"');
    target = doc.querySelector(`[${PAGELENS_ATTR}="${escaped}"]`);
  }

  if (!target && quote) {
    target = findByTextFallback(doc, quote);
  }

  if (!target) {
    return {
      found: false,
      reason: 'Could not locate this passage on the page.',
    };
  }

  ensureHighlightStyles(doc);

  doc.querySelectorAll(`.${HIGHLIGHT_CLASS}`).forEach((el) => {
    el.classList.remove(HIGHLIGHT_CLASS);
  });

  if (typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  void (target as HTMLElement).offsetWidth;
  target.classList.add(HIGHLIGHT_CLASS);

  setTimeout(() => {
    target?.classList.remove(HIGHLIGHT_CLASS);
  }, 3600);

  return { found: true };
}
