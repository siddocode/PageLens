import type { ContactRow } from '../extraction/types';

const ADDRESS = /\b(?:add?ress(?:es)?|locations?|offices?|postal|pincode|zip)\b/i;
const WEBSITE = /\b(?:web\s*sites?|urls?|domains?)\b/i;
const COMPANY = /\b(?:compan(?:y|ies)|business(?:es)?|places?|names?|listings?|firms?)\b/i;
const DETAILS = /\b(?:details|everything|ratings?|categor(?:y|ies)|hours|verified|information|info)\b/i;

export function isContactQuestion(query: string): boolean {
  return /\b(?:phones?|mobile|telephone|e-?mails?|contacts?)\b/i.test(query)
    || ADDRESS.test(query) || WEBSITE.test(query) || /\b(?:ratings?|categor(?:y|ies)|opening hours)\b/i.test(query)
    || (COMPANY.test(query) && DETAILS.test(query));
}

export function wantsContactExport(query: string): boolean {
  if (!isContactQuestion(query)) return false;
  if (/\b(?:only|except|exclude|without|where|whose|filter|csv|json|why|which|compare|how many)\b/i.test(query)) return false;
  const bulk = /\b(?:all|every|each|entire|export|everything)\b/i.test(query);
  const copy = /\b(?:copy|copied|paste\w*|spreadsheet|tsv|excel|tabular)\b/i.test(query);
  return (bulk || copy) && (COMPANY.test(query) || /\bcontacts\b/i.test(query));
}

export function contactTable(rows: ContactRow[], query: string): string {
  // Keep each untrusted value in one cell and escape spreadsheet formulas.
  const cell = (value: string) => value.replace(/[\s\u0000-\u001f]+/g, ' ').trim().replace(/^[=+@"-]/, "'$&");
  const complete = /\bcontacts?\b/i.test(query) || DETAILS.test(query);
  const columns: [string, (row: ContactRow) => string][] = [
    ['Company', row => cell(row.name)],
    ['Phone', row => row.phones.join(', ')],
    ['Email', row => cell(row.emails.join(', '))],
  ];
  if (complete || ADDRESS.test(query)) columns.push(['Address', row => cell(row.addresses.join('; '))]);
  if (complete || WEBSITE.test(query)) columns.push(['Website', row => cell(row.websites.join('; '))]);
  if (complete && rows.some(row => row.details.length)) {
    columns.push(['Other details', row => cell(row.details.join(' · '))]);
  }
  return [
    columns.map(([header]) => header).join('\t'),
    ...rows.map(row => columns.map(([, value]) => value(row)).join('\t')),
  ].join('\n');
}
