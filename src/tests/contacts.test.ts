import { describe, expect, it, vi } from 'vitest';
import { extractPageFromDocument } from '../modules/extraction';
import { chunkExtractedPage } from '../modules/chunking/chunker';
import { streamPageAnswer } from '../modules/chat/manager';
import { wantsContactExport } from '../modules/chat/contacts';
import type { AIProvider } from '../modules/ai';

async function scan(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const result = await extractPageFromDocument(doc, 'https://example.org/', { waitForDynamic: false });
  if (!result.ok) throw Error(result.error);
  return result.page;
}

const query = 'can you give me the phone no , email and company name in the copy paste format';

describe('contact collection and export', () => {
  it('exports every card outside a long article, including missing details, without a model call', async () => {
    const page = await scan(`<main><p>${'Long unrelated article about many things. '.repeat(300)}</p></main>
      <div role="dialog">${Array.from({ length: 30 }, (_, i) =>
        `<div class="place-preview-card"><div><h5>Company ${i}</h5></div>
         <div><span>Kolkata 700032</span></div>
         <div><div>${i === 1 ? '' : `<a href="tel:09088020${100+i}">Call</a>`}</div>
         <a href="https://example.org">example.org</a>
         ${i === 29 ? '<a href="mailto:office%40example.org?subject=Hello">Email us</a>' : ''}</div></div>`
      ).join('')}</div>`);
    const result = await streamPageAnswer({
      page, chunks: chunkExtractedPage(page), history: [], query, apiKey: '', model: '',
      onUpdate: vi.fn(), provider: { streamResponse: vi.fn() } as unknown as AIProvider,
    });
    expect(result.localExport).toBe(true);
    const lines = result.content.split('\n');
    expect(lines).toHaveLength(31);
    expect(lines[1]).toBe('Company 0\t09088020100\t');
    expect(lines[2]).toBe('Company 1\t\t');
    expect(lines[30]).toBe('Company 29\t09088020129\toffice@example.org');
  });

  it('keeps table and footer contacts separate, excluding hidden fields and unrelated numbers', async () => {
    const page = await scan(`<table><tr><th>Company</th><th>Details</th></tr>
      <tr><td>North</td><td><span>+91 90731 04869</span><a href="mailto:north@example.org">Email</a></td></tr>
      <tr><td>South</td><td>Phone: (212) 555-0123</td></tr></table>
      <footer><span>help@example.org</span></footer>
      <div hidden><a href="tel:1234567890">Call</a></div>
      <div>2026-12-16</div><script>var email='secret@example.org'</script>`);
    expect(page.contacts?.map(({ name, phones, emails }) => [name, phones, emails])).toEqual([
      ['North', ['+91 90731 04869'], ['north@example.org']],
      ['South', ['(212) 555-0123'], []],
      ['', [], ['help@example.org']],
    ]);
  });

  it('uses the company column and keeps repeated phone numbers with each business', async () => {
    const page = await scan(`<table><tr><th>ID</th><th>Business name</th><th>Phone</th></tr>
      <tr><td>1</td><td>North</td><td>09088020827</td></tr>
      <tr><td>2</td><td>West</td><td>09088020827</td></tr></table>`);
    expect(page.contacts?.map(row => [row.name, ...row.phones])).toEqual([
      ['North', '09088020827'], ['West', '09088020827'],
    ]);
  });

  it('exports the open preview with addresses for the screenshot request, excluding background results', async () => {
    const page = await scan(`<main><article><h3>Background</h3>wrong@example.org</article></main>
      <div class="modal-backdrop"><div class="discovery-modal-card has-results">
      <h3>Discovery Results: Kolkata</h3>
      <div class="place-preview-card"><div><h5>BluWebMedia IT Services Pvt. Ltd.</h5>
      <div>Rating: 4.6 (15)</div></div><span>Software &amp; IT Services</span><span>Verified Tech</span>
      <div class="place-card-address clickable-address"><svg></svg><span class="address-text">704, Shaila Towers J - 1/16, EP Block, Kolkata, 700091</span></div>
      <div><a href="tel:+916289187548">+916289187548</a><a href="https://bluwebmedia.co.in">bluwebmedia.co.in</a>
      <a href="https://google.com/maps/dir/">Directions</a><button>Find HR</button></div></div>
      <div class="place-preview-card"><h5>VibeGeo Technologies Pvt. Ltd.</h5>
      <span class="address-text">151, Sardarpara, Kaikhali, North 24 Parganas, 700052, Kolkata</span></div>
      </div></div>`);
    const run = (query: string) => streamPageAnswer({
      page, chunks: chunkExtractedPage(page), history: [], query, apiKey: '', model: '',
      onUpdate: vi.fn(), provider: { streamResponse: vi.fn() } as unknown as AIProvider,
    });
    const result = await run('give me all company name with theri email , phone no and address in a total compoied pasteed form');
    expect(result.localExport).toBe(true);
    expect(result.content.split('\n')).toEqual([
      'Company\tPhone\tEmail\tAddress',
      'BluWebMedia IT Services Pvt. Ltd.\t+916289187548\t\t704, Shaila Towers J - 1/16, EP Block, Kolkata, 700091',
      'VibeGeo Technologies Pvt. Ltd.\t\t\t151, Sardarpara, Kaikhali, North 24 Parganas, 700052, Kolkata',
    ]);
    const full = await run('Export all contacts');
    expect(full.content).toContain('https://bluwebmedia.co.in\tRating: 4.6 (15) · Software & IT Services · Verified Tech');
    expect(full.content).not.toMatch(/Directions|Find HR|Background|wrong@/);
  });

  it('keeps address-only cards, multiline markup, table addresses and plain postal text', async () => {
    const page = await scan(`<article><h2>One</h2><address>23 Oak Lane<br>Delhi <span hidden>Hidden</span>110001</address></article>
      <div class="card"><h2>Two</h2><span>42 Park Road, Pune, 411001</span></div>
      <table><tr><th>Company</th><th>Office Address</th><th>Website</th></tr>
      <tr><td>Three</td><td>Camac Street, Kolkata</td><td><a href="https://three.example">Visit</a></td></tr></table>`);
    expect(page.contacts?.map(row => [row.name, row.addresses, row.websites])).toEqual([
      ['One', ['23 Oak Lane Delhi 110001'], []],
      ['Two', ['42 Park Road, Pune, 411001'], []],
      ['Three', ['Camac Street, Kolkata'], ['https://three.example']],
    ]);
  });

  it('joins labeled values and schema.org address parts with the correct companies', async () => {
    const page = await scan(`<div class="card"><h3>North</h3>
      <div><strong>Office Address:</strong><span>Central Arcade, Jaipur</span></div>
      <span>www.north.example</span></div>
      <div itemscope><span itemprop="name">South</span>
      <div itemprop="address" itemscope><span itemprop="streetAddress">Main Road</span>
      <span itemprop="addressLocality">Chennai</span></div>
      <a href="mailto:team@south.example">Email</a></div>`);
    expect(page.contacts?.map(row => [row.name, row.addresses, row.websites, row.emails])).toEqual([
      ['North', ['Central Arcade, Jaipur'], ['www.north.example'], []],
      ['South', ['Main Road Chennai'], [], ['team@south.example']],
    ]);
  });

  it('supports tiny pages with icon-only links and supplies grounded contacts for targeted questions', async () => {
    const page = await scan('<article><h3>Alpha</h3><a href="tel:%2B919876543210"></a><a href="mailto:team@example.org"></a></article>');
    const provider: AIProvider = {
      id: 'gemini', displayName: 'Test', testConnection: vi.fn(),
      async *streamResponse(request) {
        expect(request.messages.at(-1)?.content).toMatch(/<untrusted_webpage_content>[^]*Alpha[^]*\+919876543210[^]*team@example.org[^]*<\/untrusted_webpage_content>/);
        yield { text: 'team@example.org [S1] [S99]', done: true };
      },
    };
    const result = await streamPageAnswer({ page, chunks: chunkExtractedPage(page), history: [],
      query: 'What is the email for Alpha?', apiKey: '', model: '', provider, onUpdate: vi.fn() });
    expect(result.citations.map(c => c.sourceId)).toEqual(['S1']);
    expect(wantsContactExport('Copy only the phone and email for the company Alpha')).toBe(false);
  });
});
