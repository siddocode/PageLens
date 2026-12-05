import { describe, expect, it } from 'vitest';
import { extractPageFromDocument } from '../modules/extraction';
import { detectPageTheme } from '../modules/extraction/theme';
import { highlightSectionInDocument } from '../modules/citations/highlighter';
import { classifyTabUrl } from '../modules/extraction/url';

function makeDoc(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('Webpage Extraction across 6 webpage archetypes', () => {
  it('1. extracts a News Article cleanly and strips nav, ads, and footer', async () => {
    const doc = makeDoc(
      `<!doctype html><html><head><title>Global Grid Reaches Renewable Milestone - Daily News</title></head><body>
        <header role="banner"><nav><a href="/">Home</a><a href="/world">World</a></nav></header>
        <div class="ad-banner">Buy Cheap Insurance Now!</div>
        <article>
          <h1>Global Grid Reaches Renewable Milestone</h1>
          <p class="byline">By Jane Reporter</p>
          <p>Renewable energy accounted for over 42 percent of global electricity generation in the third quarter, according to data published by the International Energy Forum on Tuesday.</p>
          <h2>Solar and Wind Lead Expansion</h2>
          <p>Utility-scale solar installations grew by 31 percent year over year, driven by falling battery storage prices and streamlined grid interconnection policies across Europe and Asia.</p>
          <p>Grid operators noted that four-hour lithium iron phosphate batteries helped smooth evening peak demand in California, Texas, and South Australia.</p>
        </article>
        <aside class="related-posts"><p>Related: Top 10 Recipes</p></aside>
        <footer>Copyright 2026 Daily News Inc.</footer>
      </body></html>`,
    );

    const outcome = await extractPageFromDocument(doc, 'https://dailynews.example.com/energy/renewable-milestone', {
      waitForDynamic: false,
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    expect(outcome.page.domain).toBe('dailynews.example.com');
    expect(outcome.page.title).toContain('Global Grid Reaches Renewable Milestone');
    expect(outcome.page.fullText).toContain('42 percent of global electricity generation');
    expect(outcome.page.fullText).toContain('Utility-scale solar installations');
    expect(outcome.page.fullText).not.toContain('Buy Cheap Insurance Now');
    expect(outcome.page.fullText).not.toContain('Copyright 2026');
    expect(outcome.page.sections.length).toBeGreaterThanOrEqual(3);
  });

  it('2. extracts Technical Documentation with tables, code blocks, and lists', async () => {
    const doc = makeDoc(
      `<!doctype html><html><head><title>Streams API Reference - DevDocs</title></head><body>
        <nav role="navigation"><a href="/docs">Docs</a><a href="/api">API</a></nav>
        <main>
          <h1>Streams API Reference</h1>
          <p>The Streams API allows JavaScript to programmatically access streams of data received over the network and process them incrementally without buffering the full payload in memory.</p>
          <h2>Configuration Options</h2>
          <table>
            <thead><tr><th>Option</th><th>Type</th><th>Description</th></tr></thead>
            <tbody>
              <tr><td>highWaterMark</td><td>number</td><td>Maximum queue size before backpressure applies</td></tr>
              <tr><td>signal</td><td>AbortSignal</td><td>Cancels stream reading when aborted</td></tr>
            </tbody>
          </table>
          <h2>Example Usage</h2>
          <pre><code>const reader = response.body.getReader();
const { value, done } = await reader.read();</code></pre>
          <ul>
            <li>Supports backpressure signaling automatically.</li>
            <li>Compatible with Web Workers and Chrome Service Workers.</li>
          </ul>
        </main>
      </body></html>`,
    );

    const outcome = await extractPageFromDocument(doc, 'https://docs.example.dev/streams-api', {
      waitForDynamic: false,
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    expect(outcome.page.fullText).toContain('highWaterMark');
    expect(outcome.page.fullText).toContain('AbortSignal');
    expect(outcome.page.fullText).toContain('response.body.getReader()');
    expect(outcome.page.sections.some((s) => s.type === 'table')).toBe(true);
    expect(outcome.page.sections.some((s) => s.type === 'code')).toBe(true);
  });

  it('3. extracts a Blog Post with blockquotes and strips comments', async () => {
    const doc = makeDoc(
      `<!doctype html><html><head><title>Why Local-First Software Wins</title></head><body>
        <article>
          <h1>Why Local-First Software Wins</h1>
          <p>Modern browser applications increasingly rely on IndexedDB and WebAssembly to keep user data responsive even when offline or on flaky mobile networks.</p>
          <blockquote>Latency is the silent killer of creative flow; local state makes every keystroke feel instantaneous.</blockquote>
          <p>By keeping storage on the client, developers eliminate entire classes of server scaling costs while giving users genuine ownership of their documents.</p>
        </article>
        <section id="comments"><p>User123: Great post! Check out my spam link.</p></section>
      </body></html>`,
    );

    const outcome = await extractPageFromDocument(doc, 'https://blog.example.org/local-first', {
      waitForDynamic: false,
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    expect(outcome.page.fullText).toContain('Latency is the silent killer');
    expect(outcome.page.fullText).toContain('IndexedDB and WebAssembly');
    expect(outcome.page.fullText).not.toContain('spam link');
  });

  it('4. extracts a Government Website with structured policy details and definition lists', async () => {
    const doc = makeDoc(
      `<!doctype html><html><head><title>Small Business Clean Energy Grant - GovPortal</title></head><body>
        <div role="banner">Official Government Website</div>
        <main id="main-content">
          <h1>Small Business Clean Energy Grant Program</h1>
          <p>Eligible small businesses with fewer than 50 full-time employees may apply for matching grants covering up to 35 percent of solar or heat-pump installation costs.</p>
          <h2>Key Deadlines</h2>
          <dl>
            <dt>Application Window</dt>
            <dd>Opens March 1, 2026 and closes June 30, 2026 at 5:00 PM EST.</dd>
            <dt>Award Notification</dt>
            <dd>Applicants are notified within 60 calendar days of submission.</dd>
          </dl>
          <h2>Required Documents</h2>
          <ol>
            <li>Completed Form CE-104 signed by an authorized officer.</li>
            <li>Two independent contractor estimates for the proposed upgrade.</li>
          </ol>
        </main>
      </body></html>`,
    );

    const outcome = await extractPageFromDocument(doc, 'https://energy.gov.example/grants/clean-energy', {
      waitForDynamic: false,
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    expect(outcome.page.fullText).toContain('fewer than 50 full-time employees');
    expect(outcome.page.fullText).toContain('June 30, 2026');
    expect(outcome.page.fullText).toContain('Form CE-104');
  });

  it('5. extracts a Long-Form Article (2,500+ words) across multiple headings', async () => {
    const sectionsHtml = Array.from({ length: 8 }, (_, idx) => {
      const para = `Section ${idx + 1} explores the historical evolution of distributed systems and consensus protocols in depth. `.repeat(
        24,
      );
      return `<h2>Chapter ${idx + 1}: Distributed Systems Topic ${idx + 1}</h2><p>${para}</p>`;
    }).join('\n');

    const doc = makeDoc(
      `<!doctype html><html><head><title>A Deep History of Consensus</title></head><body>
        <article><h1>A Deep History of Consensus</h1>${sectionsHtml}</article>
      </body></html>`,
    );

    const outcome = await extractPageFromDocument(doc, 'https://longform.example.com/consensus-history', {
      waitForDynamic: false,
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    expect(outcome.page.wordCount).toBeGreaterThan(2200);
    expect(outcome.page.headings.length).toBeGreaterThanOrEqual(8);
  });

  it('6. extracts an E-Commerce Product Page (specs, price, features) via Readability or fallback', async () => {
    const doc = makeDoc(
      `<!doctype html><html><head><title>AeroSound Pro Wireless Headphones - Shop</title></head><body>
        <nav>Categories | Cart | Account</nav>
        <div class="product-page">
          <h1>AeroSound Pro Wireless Headphones</h1>
          <p>Price: $249.00 — In Stock with free two-day shipping.</p>
          <h2>Highlights</h2>
          <ul>
            <li>Active Noise Cancellation up to 45 dB</li>
            <li>40-hour battery life with USB-C fast charging</li>
            <li>Multipoint Bluetooth 5.4 connectivity</li>
          </ul>
          <h2>Technical Specifications</h2>
          <table>
            <tr><th>Weight</th><td>254 grams</td></tr>
            <tr><th>Driver Size</th><td>40 mm custom titanium</td></tr>
            <tr><th>Warranty</th><td>2-year limited hardware warranty</td></tr>
          </table>
        </div>
      </body></html>`,
    );

    const outcome = await extractPageFromDocument(doc, 'https://shop.example.com/p/aerosound-pro', {
      waitForDynamic: false,
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    expect(outcome.page.title).toContain('AeroSound Pro');
    expect(outcome.page.fullText).toContain('$249.00');
    expect(outcome.page.fullText).toContain('40-hour battery life');
    expect(outcome.page.fullText).toContain('254 grams');
  });

  it('7. extracts collapsed <details> and hidden accordion panels when present in DOM', async () => {
    const doc = makeDoc(
      `<!doctype html><html><head><title>Developer Portfolio</title></head><body>
        <main>
          <h1>Jane Doe — Software Engineer</h1>
          <p>Building full-stack web applications with TypeScript, React, and PostgreSQL.</p>
          <details>
            <summary>Projects</summary>
            <p>ApplySmart is an AI-powered job application tracker built with Next.js and Redis caching for real-time status updates.</p>
          </details>
          <div role="region" data-state="closed" hidden>
            <h2>Open Source</h2>
            <p>Contributed automated Jest tests and internationalization support to the p5.js web editor project.</p>
          </div>
        </main>
      </body></html>`,
    );

    const outcome = await extractPageFromDocument(doc, 'https://portfolio.example.com', {
      waitForDynamic: false,
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    expect(outcome.page.fullText).toContain('ApplySmart is an AI-powered job application tracker');
    expect(outcome.page.fullText).toContain('automated Jest tests and internationalization');
  });
});

describe('Unsupported pages and citation highlighting', () => {
  it('rejects internal browser URLs and Chrome Web Store URLs', () => {
    expect(classifyTabUrl('chrome://settings').isSupported).toBe(false);
    expect(classifyTabUrl('chrome-extension://abcdef/sidepanel.html').isSupported).toBe(false);
    expect(classifyTabUrl('about:blank').isSupported).toBe(false);
    expect(classifyTabUrl('https://chromewebstore.google.com/detail/xyz').isSupported).toBe(false);
    expect(classifyTabUrl('https://developer.chrome.com/docs/extensions').isSupported).toBe(true);
  });

  it('returns EMPTY_CONTENT for blank or canvas-only pages', async () => {
    const doc = makeDoc('<!doctype html><html><body><canvas width="800" height="600"></canvas></body></html>');
    const outcome = await extractPageFromDocument(doc, 'https://canvasapp.example.com', {
      waitForDynamic: false,
    });

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.code).toBe('EMPTY_CONTENT');
    }
  });

  it('highlights the original DOM paragraph by sectionId and by text fallback', async () => {
    const doc = makeDoc(
      `<!doctype html><html><body><article>
        <h1>Testing Highlights</h1>
        <p>First introductory paragraph with plenty of readable content for extraction testing.</p>
        <p>Second specific paragraph mentioning quantum error correction thresholds in detail.</p>
      </article></body></html>`,
    );

    const outcome = await extractPageFromDocument(doc, 'https://example.com/highlight', {
      waitForDynamic: false,
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const targetSection = outcome.page.sections.find((s) =>
      s.text.includes('quantum error correction'),
    );
    expect(targetSection).toBeDefined();

    const byId = highlightSectionInDocument(doc, targetSection!.id);
    expect(byId.found).toBe(true);

    const byTextFallback = highlightSectionInDocument(
      doc,
      'non-existent-id',
      'quantum error correction thresholds',
    );
    expect(byTextFallback.found).toBe(true);
  });
});

describe('Page theme detection', () => {
  it('detects dark mode from dark body/html background color', () => {
    const darkBody = makeDoc('<!doctype html><html><body style="background-color: #121212; color: #f5f5f5;"><p>Hello</p></body></html>');
    expect(detectPageTheme(darkBody)).toBe('dark');

    const darkHtml = makeDoc('<!doctype html><html style="background-color: rgb(15, 23, 42);"><body><p>Hello</p></body></html>');
    expect(detectPageTheme(darkHtml)).toBe('dark');
  });

  it('detects light mode from light background or default unstyled page', () => {
    const lightBody = makeDoc('<!doctype html><html><body style="background-color: #ffffff; color: #111;"><p>Hello</p></body></html>');
    expect(detectPageTheme(lightBody)).toBe('light');

    const unstyled = makeDoc('<!doctype html><html><body><p>Default browser canvas</p></body></html>');
    expect(detectPageTheme(unstyled)).toBe('light');
  });

  it('uses the light page canvas when a main element has its own dark background', () => {
    const doc = makeDoc('<body style="background-color: #f3f0e8"><main style="background-color: #161618">Card</main></body>');

    expect(detectPageTheme(doc)).toBe('light');
  });

  it('detects the painted app shell and accounts for translucent overlays', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const page = frame.contentDocument!;
      page.body.innerHTML = '<main><div></div></main>';
      const shell = page.querySelector('main')!;
      const overlay = page.querySelector('div')!;
      page.body.style.backgroundColor = '#f3f0e8';
      shell.style.backgroundColor = '#161618';
      overlay.style.backgroundColor = 'rgba(0, 0, 0, 0.2)';
      Object.defineProperty(page, 'elementsFromPoint', {
        value: () => [overlay, shell, page.body, page.documentElement],
      });

      expect(detectPageTheme(page)).toBe('dark');

      shell.style.backgroundColor = 'transparent';
      expect(detectPageTheme(page)).toBe('light');
    } finally {
      frame.remove();
    }
  });

  it('falls back to theme attributes, classes, and meta color-scheme when background is transparent', () => {
    const attrDark = makeDoc('<!doctype html><html data-theme="dark"><body><p>Dark</p></body></html>');
    expect(detectPageTheme(attrDark)).toBe('dark');

    const classDark = makeDoc('<!doctype html><html class="dark"><body><p>Dark</p></body></html>');
    expect(detectPageTheme(classDark)).toBe('dark');

    const metaDark = makeDoc('<!doctype html><html><head><meta name="color-scheme" content="dark"></head><body><p>Dark</p></body></html>');
    expect(detectPageTheme(metaDark)).toBe('dark');
  });

  it('includes detected pageTheme in extractPageFromDocument output', async () => {
    const doc = makeDoc(
      `<!doctype html><html data-color-mode="dark"><body style="background-color: rgb(13, 17, 23);"><article>
        <h1>Dark Mode Docs</h1>
        <p>This documentation page uses a dark background theme and has enough readable text for extraction.</p>
      </article></body></html>`,
    );
    const outcome = await extractPageFromDocument(doc, 'https://docs.example.com/dark', {
      waitForDynamic: false,
    });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.page.pageTheme).toBe('dark');
    }
  });
});
