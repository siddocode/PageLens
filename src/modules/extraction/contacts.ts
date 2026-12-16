import { normalizeText, PAGELENS_ATTR } from './cleaner';
import type { ContactRow, PageSection } from './types';

const NAME = 'h1,h2,h3,h4,h5,h6,[role="heading"],[itemprop="name"],.company-name,.business-name,.name,.title';
const ROW = 'tr,[role="row"]';
const CARD = 'article,li,[role="listitem"],[itemscope],.card,[class$="-card"],[class*="-card "]';
const LINK = 'a[href^="tel:" i],a[href^="mailto:" i]';
const EMAIL = /[\w.%+-]{1,64}@[\w.-]{1,253}\.[a-z]{2,}\b/gi;
const PHONE = /(?:\+?\d|\(\d)[\d ().\u00a0-]{5,}\d/g;
const digits = (value: string) => value.replace(/\D/g, '');

function visible(el: Element): boolean {
  if (el.closest('script,style,noscript,template,svg,textarea,select,[hidden],[aria-hidden="true"],dialog:not([open])')) return false;
  if (el.checkVisibility) return el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(node.getAttribute('style') ?? '')) return false;
  }
  return true;
}

const DIALOG = 'dialog[open],[role="dialog"],[aria-modal="true"],.modal,.modal-backdrop,.modal-overlay,[class$="-modal"],[class*="-modal "]';
const ADDRESS = 'address,[itemprop="address"],[itemprop="streetAddress"],[class*="address" i],.location,[data-label="Address" i]';
const WEBSITE = '[itemprop="url"],[class*="website" i],[data-label="Website" i]';
const POSTAL = /\b(?:street|road|lane|avenue|boulevard|floor|block|nagar|sector|tower[s]?|plaza|park|rd|st|ave)\b/i;

function looksLikeAddress(text: string): boolean {
  return /^(?:(?:office|postal|street|physical|business)\s+)?(?:address|location)\s*:/i.test(text)
    || (text.length <= 250 && /[a-z]/i.test(text) && (
      (/\b\d{5,6}\b/.test(text) && (text.includes(',') || /^[a-z ]+\s\d{6}$/i.test(text)))
      || (/\d/.test(text) && POSTAL.test(text) && (text.includes(',') || /^\d+\s/.test(text)))
    ));
}

function websiteOf(el: Element, labeled = false): string {
  const text = normalizeText(el.textContent ?? '');
  const href = el.getAttribute('href') ?? el.querySelector('a[href]')?.getAttribute('href');
  const value = href || text.replace(/^website:\s*/i, '');
  if (!/^(?:https?:\/\/|www\.)/i.test(value) && !/^[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?:\/\S*)?$/i.test(value)) return '';
  try {
    const url = new URL(/^https?:/i.test(value) ? value : 'https://' + value);
    if (url.username || url.password || /(?:^|\.)(?:maps\.google\.[\w.]+|goo\.gl|linkedin\.com)$/i.test(url.hostname)
        || /\/maps\//i.test(url.pathname)) return '';
    if (!labeled && href && !/website|homepage|visit site/i.test(text + ' ' + el.getAttribute('title'))
        && !text.toLowerCase().includes(url.hostname.replace(/^www\./, ''))) return '';
    return value;
  } catch {
    return '';
  }
}

function add(values: string[], value: string) {
  if (value && !values.includes(value)) values.push(value);
}

// Join the visible pieces of a multi-line address without swallowing contact links or controls.
function fieldText(el: Element): string {
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest('button,script,style,svg,' + LINK) || !visible(parent)) continue;
    const text = normalizeText(node.nodeValue ?? '');
    if (text) parts.push(text);
  }
  return parts.join(' ').replace(/\s+,/g, ',');
}

function addressOf(el: Element): string {
  const value = fieldText(el).replace(/^(?:(?:office|postal|street|physical|business)\s+)?(?:address|location)\s*:?\s+/i, '');
  if (!value || value.length > 400 || /@|^(?:address|location|email|phone|copy address)\s*:?$/i.test(value)) return '';
  return value;
}

function tableFields(row: Element) {
  const headers = row.closest('table,[role="table"],[role="grid"]')?.querySelector('tr,[role="row"]')
    ?.querySelectorAll('th,[role="columnheader"]');
  const cells = row.querySelectorAll('td,[role="cell"],[role="gridcell"],[role="rowheader"]');
  return Array.from(headers ?? []).map((header, i) => ({
    label: normalizeText(header.textContent ?? ''), cell: cells[i],
  }));
}

function nameOf(el: Element): string {
  let label = el.querySelector(NAME) ?? el.querySelector('strong,b');
  if (el.matches(ROW)) {
    const named = tableFields(el).find(field => /company|name|business/i.test(field.label));
    label = named?.cell ?? el.querySelector('th,td,[role="cell"],[role="rowheader"]');
  } else if (!label && el.matches(CARD)) {
    label = el.firstElementChild;
  }
  if (!label || !visible(label)) return '';
  const text = normalizeText(label.textContent ?? '');
  return text.length <= 160 && !/@|\d{7}|^(?:phone|email|mobile|call|contact|address|location|website|office address)\s*:?$/i.test(text) ? text : '';
}

function groupFor(el: Element): Element {
  const row = el.closest(ROW);
  if (row) return row;
  const fallback = el.closest(CARD) ?? (el.parentElement === el.ownerDocument.body ? el : el.parentElement) ?? el;
  if (el.matches('[itemprop="address"]') && el.parentElement?.closest(CARD)) return el.parentElement.closest(CARD)!;
  if (el.matches(CARD)) return el;
  const postal = el.closest('[itemprop="address"],address');
  if (postal && postal !== el) return groupFor(postal);
  if (el.matches('address') && !el.closest(CARD) && !el.parentElement?.querySelector(NAME)) return el;
  for (let node = el.parentElement; node && node.tagName !== 'BODY'; node = node.parentElement) {
    if (node.childElementCount > 50 || node.matches(DIALOG)) break;
    const labels = node.querySelectorAll(NAME + ',strong,b');
    if (labels.length > 1 && !node.matches(CARD) && node.querySelectorAll(NAME).length !== 1) break;
    if (labels.length && nameOf(node)) return node;
    if (node.matches(CARD)) return node;
    if (node.tagName === 'FOOTER') break;
  }
  return fallback;
}

function targetOf(link: Element): string {
  const raw = link.getAttribute('href')?.split('?')[0] ?? '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

// Read the live DOM independently of article cleanup, including short links,
// modal results, and contact details outside the main article.
export function extractContacts(doc: Document): ContactRow[] {
  const groups = new Map<Element, ContactRow>();
  const dialogs = Array.from(doc.querySelectorAll(DIALOG)).filter(visible);
  function rowFor(group: Element): ContactRow {
    let row = groups.get(group);
    if (!row) {
      const id = group.getAttribute(PAGELENS_ATTR) ?? `contact-${groups.size}`;
      row = {
        id, name: nameOf(group), phones: [], emails: [], addresses: [], websites: [], details: [],
        inDialog: dialogs.some(dialog => dialog.contains(group)),
      };
      group.setAttribute(PAGELENS_ATTR, row.id);
      groups.set(group, row);
    }
    return row;
  }

  // A location or website can be the only published contact for a company.
  for (const el of doc.querySelectorAll(ADDRESS)) {
    if (!visible(el) || el.matches('button,input,textarea') || el.querySelector(CARD + ',table')) continue;
    const outer = el.parentElement?.closest(ADDRESS);
    if (outer && !outer.querySelector(CARD + ',table')) continue;
    const address = addressOf(el);
    if (address) add(rowFor(groupFor(el)).addresses, address);
  }
  for (const el of doc.querySelectorAll('a[href],' + WEBSITE)) {
    const website = websiteOf(el, el.matches(WEBSITE));
    if (website && visible(el) && (el.matches(WEBSITE) || el.closest(CARD + ',' + ROW) || /website|homepage/i.test(el.textContent ?? ''))) {
      add(rowFor(groupFor(el)).websites, website);
    }
  }
  for (const row of doc.querySelectorAll(ROW)) {
    if (!visible(row)) continue;
    for (const { label, cell } of tableFields(row)) {
      if (!cell || !visible(cell) || /e-?mail|phone|telephone|fax/i.test(label)) continue;
      if (/\b(?:address|location|office|city|state|postal|pin code|postcode|zip)\b/i.test(label)) {
        const address = addressOf(cell);
        if (address) add(rowFor(row).addresses, address);
      } else if (/website|homepage|url/i.test(label)) {
        const website = websiteOf(cell, true);
        if (website) add(rowFor(row).websites, website);
      }
    }
  }

  const candidates = new Set<Element>();
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    const parent = text.parentElement;
    if (!parent || parent.matches('script,style,noscript,textarea')) continue;
    const line = normalizeText(text.nodeValue ?? '');
    if (/^(?:(?:office|street|postal|physical|business)\s+)?(?:address|location)\s*:?$/i.test(line)
        && !parent.closest('table,button,' + ADDRESS) && visible(parent)) {
      const sibling = parent.nextElementSibling;
      if (sibling && visible(sibling) && !sibling.matches('button,' + CARD + ',' + NAME)) {
        const address = addressOf(sibling);
        if (address) add(rowFor(groupFor(parent)).addresses, address);
      }
    } else if (line && looksLikeAddress(line) && !parent.closest(ADDRESS + ',button,svg,table') && visible(parent)) {
      const group = groupFor(parent);
      if (group !== doc.body && !line.includes('@')) {
        add(rowFor(group).addresses, line.replace(/^(?:office )?(?:address|location)\s*:\s*/i, ''));
      }
    }
    if (/^(?:website:\s*|www\.|https?:\/\/)/i.test(line) && !parent.closest('a,button') && parent.closest(CARD) && visible(parent)) {
      const website = websiteOf(parent);
      if (website) add(rowFor(groupFor(parent)).websites, website);
    }
    if (/@|(?:\d[ ().\u00a0-]*){7}/.test(text.nodeValue ?? '')) {
      candidates.add(parent.closest(LINK) ?? parent);
    }
  }
  doc.querySelectorAll(LINK).forEach(link => candidates.add(link));

  for (const el of candidates) {
    if (!visible(el)) continue;
    const href = targetOf(el);
    const direct = Array.from(el.childNodes).filter(n => n.nodeType === 3).map(n => n.nodeValue).join(' ');
    const text = /^tel:/i.test(href) ? el.textContent ?? '' : direct;
    const emailText = /^mailto:/i.test(href) ? href.slice(7) : text;
    const emails = emailText.includes('@') ? emailText.match(EMAIL) ?? [] : [];
    const tel = /^tel:/i.test(href) ? href.slice(4).split(';')[0] : '';
    const phoneText = tel || (text.includes('@') ? text.replace(EMAIL, '') : text);
    const phones = (phoneText.match(PHONE) ?? []).filter(p => {
      const size = digits(p).length;
      if (size < 7 || size > 15) return false;
      if (tel) return true;
      if (/^\d{4}[-.]\d{1,2}[-.]\d{1,2}$|^\d{1,3}(?:\.\d{1,3}){3}$/.test(p)) return false;
      return /phone|mobile|tel\b|call|fax/i.test(text)
        || (size >= 10 && (phoneText.trim() === p || p.startsWith('+') || emails.length > 0));
    });
    if (!emails.length && !phones.length) continue;
    const row = rowFor(groupFor(el));
    for (const email of emails) {
      if (!row.emails.includes(email)) row.emails.push(email);
    }
    for (const phone of phones) {
      if (!row.phones.some(value => digits(value) === digits(phone))) row.phones.push(phone);
    }
  }

  // Include named peers with empty fields in repeated directory layouts.
  const visited = new Set<Element>();
  for (const group of groups.keys()) {
    const parent = group.parentElement;
    if (!parent || visited.has(parent) || !group.matches(`${CARD},${ROW}`)) continue;
    visited.add(parent);
    for (const peer of parent.children) {
      if (peer.tagName !== group.tagName || peer.matches('tr:has(th):not(:has(td))')) continue;
      if (group.classList.length && !Array.from(group.classList).some(c => peer.classList.contains(c))) continue;
      if (visible(peer) && nameOf(peer)) rowFor(peer);
    }
  }
  // Retain other visible fields (category, ratings, hours, etc.) for follow-up questions.
  // Never mix a results dialog with a different directory behind it.
  const scope = dialogs.reverse().find(dialog => [...groups.keys()].some(group => dialog.contains(group)));
  const seen = new Set<string>();
  return [...groups.keys()]
    .filter(group => !scope || scope.contains(group))
    .sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)
    .map(group => {
      const row = groups.get(group)!;
      if (row.name && group !== doc.body && group.childElementCount <= 50) {
        const known = [row.name, ...row.addresses, ...row.emails, ...row.phones, ...row.websites];
        const nodes = doc.createTreeWalker(group, NodeFilter.SHOW_TEXT);
        for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
          const parent = node.parentElement;
          const value = normalizeText(node.nodeValue ?? '');
          if (!value || /^(?:office )?(?:address|email|website|phone|location)\s*:?$/i.test(value)
              || !parent || parent.closest('a,button,svg,' + ADDRESS) || !visible(parent)) continue;
          if (!known.some(field => field === value || (value.length > 3 && field.includes(value)))) {
            add(row.details, value);
          }
          if (row.details.length >= 30) break;
        }
      }
      return row;
    })
    .filter(row => {
      const key = JSON.stringify([row.name, row.phones, row.emails, row.addresses, row.websites]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function contactSections(rows: ContactRow[]): PageSection[] {
  return rows.map(({ id, name, phones, emails, addresses, websites, details }, order) => {
    const text = `Company: ${name} | Phone: ${phones.join(', ')} | Email: ${emails.join(', ')} | Address: ${addresses.join('; ')} | Website: ${websites.join(', ')} | Details: ${details.join(' ')}`;
    return { id, heading: name || 'Contact', type: 'paragraph', text, wordCount: text.split(/\s+/).length, order };
  });
}
