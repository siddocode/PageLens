import type { PageSection, SectionElementType } from './types';

const NOISE_SELECTORS = [
  'script',
  'style',
  'noscript',
  'iframe',
  'svg',
  'canvas',
  'template',
  'audio',
  'video',
  'nav',
  'footer',
  'aside',
  'form[role="search"]',
  '[role="navigation"]',
  '[role="banner"]',
  '[role="contentinfo"]',
  '[role="complementary"]',
  '[role="search"]',
  '.advertisement',
  '.ad-container',
  '.ad-banner',
  '.ads',
  '[data-ad]',
  '[data-testid*="ad-"]',
  '.cookie-banner',
  '.cookie-consent',
  '.newsletter-signup',
  '.social-share',
  '.share-buttons',
  '.related-posts',
  '.comments-section',
  '#comments',
];

export const PAGELENS_ATTR = 'data-pagelens-id';

export function normalizeText(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

function isExpandableContentPanel(el: Element): boolean {
  return Boolean(
    el.closest('details, [role="region"], [role="tabpanel"], [data-state="closed"], [data-accordion]'),
  );
}

export function isElementHidden(el: Element): boolean {
  if (isExpandableContentPanel(el)) {
    return false;
  }
  if (el.getAttribute('aria-hidden') === 'true') {
    // Allow aria-hidden accordion panels that have substantial text, skip decorative icons/empty nodes
    const words = countWords(el.textContent ?? '');
    if (words < 8) return true;
    return false;
  }
  if (el.hasAttribute('hidden')) {
    const words = countWords(el.textContent ?? '');
    return words < 8;
  }
  const styleAttr = el.getAttribute('style') ?? '';
  if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(styleAttr)) {
    const words = countWords(el.textContent ?? '');
    return words < 8;
  }
  return false;
}

export function expandCollapsedDetailsInClone(root: ParentNode): void {
  const ownerDoc = root instanceof Document ? root : root.ownerDocument;
  root.querySelectorAll('details').forEach((details) => {
    if (!ownerDoc) {
      details.setAttribute('open', '');
      return;
    }
    const wrapper = ownerDoc.createElement('div');
    Array.from(details.childNodes).forEach((child) => {
      if (child.nodeType === 1 && (child as Element).tagName.toLowerCase() === 'summary') {
        const h = ownerDoc.createElement('h3');
        h.textContent = child.textContent ?? '';
        wrapper.appendChild(h);
      } else {
        wrapper.appendChild(child.cloneNode(true));
      }
    });
    details.replaceWith(wrapper);
  });
  root.querySelectorAll('[hidden]').forEach((el) => {
    if (countWords(el.textContent ?? '') >= 8 || isExpandableContentPanel(el)) {
      el.removeAttribute('hidden');
    }
  });
}

export function stripNoiseElements(root: ParentNode): void {
  const selector = NOISE_SELECTORS.join(',');
  const nodes = Array.from(root.querySelectorAll(selector));
  for (const node of nodes) {
    node.remove();
  }
}

export function formatTableAsMarkdown(table: Element): string {
  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length === 0) return '';

  const matrix: string[][] = [];
  for (const row of rows) {
    const cells = Array.from(row.querySelectorAll('th, td')).map((cell) =>
      normalizeText(cell.textContent ?? '').replace(/\|/g, '\\|'),
    );
    if (cells.some((c) => c.length > 0)) {
      matrix.push(cells);
    }
  }
  if (matrix.length === 0) return '';

  const colCount = Math.max(...matrix.map((r) => r.length));
  const padded = matrix.map((r) => {
    const copy = [...r];
    while (copy.length < colCount) copy.push('');
    return copy;
  });

  const header = `| ${padded[0]!.join(' | ')} |`;
  const separator = `| ${padded[0]!.map(() => '---').join(' | ')} |`;
  const body = padded.slice(1).map((r) => `| ${r.join(' | ')} |`);

  return [header, separator, ...body].join('\n');
}

export function formatListText(list: Element): string {
  const isOrdered = list.tagName.toLowerCase() === 'ol';
  const items = Array.from(list.children).filter((el) => el.tagName.toLowerCase() === 'li');
  const lines: string[] = [];

  items.forEach((item, index) => {
    const text = normalizeText(item.textContent ?? '');
    if (text.length > 0) {
      lines.push(isOrdered ? `${index + 1}. ${text}` : `- ${text}`);
    }
  });

  return lines.join('\n');
}

/**
 * Tags candidate content elements on the live DOM with stable data-pagelens-id attributes
 * so citations can scroll directly to and highlight the original element.
 */
export function tagLiveDomElements(doc: Document): Map<string, string> {
  const textToId = new Map<string, string>();
  const candidates = doc.querySelectorAll(
    'h1, h2, h3, h4, h5, h6, p, li, table, blockquote, pre, dd, dt',
  );

  let counter = 0;
  for (const el of candidates) {
    if (isElementHidden(el)) continue;
    const text = normalizeText(el.textContent ?? '');
    if (text.length < 4) continue;

    let id = el.getAttribute(PAGELENS_ATTR);
    if (!id) {
      id = `sec-${counter++}`;
      el.setAttribute(PAGELENS_ATTR, id);
    } else {
      counter++;
    }

    const key = text.slice(0, 100).toLowerCase();
    if (!textToId.has(key)) {
      textToId.set(key, id);
    }
  }

  return textToId;
}

/**
 * Extracts structured PageSections from a cleaned DOM container.
 */
export function extractSectionsFromContainer(
  container: Element,
  defaultHeading: string,
  liveTextToId?: Map<string, string>,
): PageSection[] {
  const sections: PageSection[] = [];
  const seenTexts = new Set<string>();
  let currentHeading = defaultHeading || 'Overview';
  let currentHeadingLevel: number | undefined;
  let order = 0;

  const blockSelector = 'h1, h2, h3, h4, h5, h6, p, ul, ol, table, blockquote, pre, dl';
  const elements = Array.from(container.querySelectorAll(blockSelector));

  for (const el of elements) {
    if (isElementHidden(el)) continue;

    // Skip elements nested inside an already-handled block (e.g. <p> inside <table> or <li>)
    const parentBlock = el.parentElement?.closest('table, ul, ol, pre, blockquote');
    if (parentBlock && container.contains(parentBlock) && parentBlock !== el) {
      continue;
    }

    const tag = el.tagName.toLowerCase();
    let type: SectionElementType = 'paragraph';
    let text = '';

    if (/^h[1-6]$/.test(tag)) {
      text = normalizeText(el.textContent ?? '');
      if (text.length < 2) continue;
      currentHeading = text;
      currentHeadingLevel = Number(tag.slice(1));
      type = 'heading';
    } else if (tag === 'table') {
      text = formatTableAsMarkdown(el);
      type = 'table';
    } else if (tag === 'ul' || tag === 'ol') {
      text = formatListText(el);
      type = 'list';
    } else if (tag === 'dl') {
      const pairs: string[] = [];
      const children = Array.from(el.children);
      for (let i = 0; i < children.length; i++) {
        const child = children[i]!;
        const cTag = child.tagName.toLowerCase();
        const cText = normalizeText(child.textContent ?? '');
        if (!cText) continue;
        if (cTag === 'dt') {
          const next = children[i + 1];
          if (next && next.tagName.toLowerCase() === 'dd') {
            pairs.push(`- **${cText}**: ${normalizeText(next.textContent ?? '')}`);
            i++;
          } else {
            pairs.push(`- **${cText}**`);
          }
        } else if (cTag === 'dd') {
          pairs.push(`- ${cText}`);
        }
      }
      text = pairs.join('\n');
      type = 'list';
    } else if (tag === 'pre') {
      const rawCode = (el.textContent ?? '').trim();
      if (rawCode.length < 2) continue;
      text = `\`\`\`\n${rawCode}\n\`\`\``;
      type = 'code';
    } else if (tag === 'blockquote') {
      text = normalizeText(el.textContent ?? '');
      type = 'blockquote';
    } else {
      text = normalizeText(el.textContent ?? '');
      type = 'paragraph';
    }

    if (!text || text.length < 3) continue;

    // Deduplicate identical consecutive or repeated boilerplate strings
    const dedupeKey = `${type}:${text.slice(0, 120).toLowerCase()}`;
    if (seenTexts.has(dedupeKey)) continue;
    seenTexts.add(dedupeKey);

    const existingId =
      el.getAttribute(PAGELENS_ATTR) ??
      el.querySelector(`[${PAGELENS_ATTR}]`)?.getAttribute(PAGELENS_ATTR) ??
      liveTextToId?.get(text.slice(0, 100).toLowerCase());

    const id = existingId || `sec-auto-${order}`;

    sections.push({
      id,
      heading: currentHeading,
      headingLevel: currentHeadingLevel,
      type,
      text,
      wordCount: countWords(text),
      order: order++,
    });
  }

  return sections;
}

/**
 * Waits briefly for dynamically rendered SPA content if the DOM looks nearly empty.
 */
export async function waitForDynamicContent(doc: Document, timeoutMs = 600): Promise<void> {
  const initialWords = countWords(doc.body?.textContent ?? '');
  if (initialWords >= 40) return;
  if (typeof MutationObserver === 'undefined' || !doc.body) return;

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      clearTimeout(timer);
      resolve();
    };

    const observer = new MutationObserver(() => {
      if (countWords(doc.body?.textContent ?? '') >= 40) {
        finish();
      }
    });

    observer.observe(doc.body, { childList: true, subtree: true, characterData: true });
    const timer = setTimeout(finish, timeoutMs);
  });
}

