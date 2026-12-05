import type { PageTheme } from './types';

export type { PageTheme };

interface ParsedColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

let cachedCanvasCtx: CanvasRenderingContext2D | null | undefined;

/**
 * Resolves any valid CSS color (including oklch, oklab, hsl, color(srgb ...), named colors)
 * into RGBA via an offscreen 1x1 canvas in real browsers. Returns null in jsdom/headless.
 */
function resolveColorViaCanvas(doc: Document, value: string): ParsedColor | null {
  try {
    if (cachedCanvasCtx === undefined) {
      const canvas = doc.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      cachedCanvasCtx = canvas.getContext('2d', { willReadFrequently: true });
    }
    if (!cachedCanvasCtx) return null;

    cachedCanvasCtx.clearRect(0, 0, 1, 1);
    cachedCanvasCtx.fillStyle = 'rgba(0, 0, 0, 0)';
    cachedCanvasCtx.fillStyle = value;
    cachedCanvasCtx.fillRect(0, 0, 1, 1);
    const data = cachedCanvasCtx.getImageData(0, 0, 1, 1).data;
    return {
      r: data[0] ?? 0,
      g: data[1] ?? 0,
      b: data[2] ?? 0,
      a: (data[3] ?? 0) / 255,
    };
  } catch {
    return null;
  }
}

/**
 * Parses CSS rgb(), rgba(), or hex color strings into RGBA components.
 */
export function parseCssColor(value: string | null | undefined, doc?: Document): ParsedColor | null {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed === 'transparent' || trimmed === 'none' || trimmed === 'inherit') {
    return null;
  }

  // rgb(r, g, b) / rgba(r, g, b, a) / rgb(r g b / a)
  const rgbMatch =
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)(?:\s*[,/]\s*(\d+(?:\.\d+)?%?))?\s*\)$/.exec(
      trimmed,
    );
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    let a = 1;
    if (rgbMatch[4] !== undefined) {
      a = rgbMatch[4].endsWith('%') ? Number(rgbMatch[4].slice(0, -1)) / 100 : Number(rgbMatch[4]);
    }
    return { r, g, b, a };
  }

  // Hex: #rgb, #rgba, #rrggbb, #rrggbbaa
  const hexMatch = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(trimmed);
  if (hexMatch) {
    const hex = hexMatch[1]!;
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0]! + hex[0]!, 16);
      const g = parseInt(hex[1]! + hex[1]!, 16);
      const b = parseInt(hex[2]! + hex[2]!, 16);
      const a = hex.length === 4 ? parseInt(hex[3]! + hex[3]!, 16) / 255 : 1;
      return { r, g, b, a };
    }
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a };
  }

  // Modern CSS colors (oklch, oklab, hsl, color(srgb ...), named colors)
  if (doc) {
    return resolveColorViaCanvas(doc, trimmed);
  }

  return null;
}

/** Perceived brightness in [0, 1] (0 = black, 1 = white). */
function getLuminance(c: ParsedColor): number {
  return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
}

function getBackgroundColor(doc: Document, el: Element): ParsedColor | null {
  try {
    const win = doc.defaultView;
    const bg = win?.getComputedStyle?.(el)?.backgroundColor || (el as HTMLElement).style?.backgroundColor;
    const parsed = parseCssColor(bg, doc);
    if (parsed && parsed.a > 0) {
      return parsed;
    }
  } catch {
    // Ignore style lookup errors
  }
  return null;
}

/**
 * Samples actual rendered background colors at 5 viewport points via elementsFromPoint().
 * Handles modern SPAs where a full-screen wrapper (e.g. #root > div, ytd-app) paints
 * a dark/light background on top of an unstyled or opposite-colored <body>.
 */
function detectFromViewportSamples(doc: Document): PageTheme | null {
  const win = doc.defaultView;
  if (!win || typeof doc.elementsFromPoint !== 'function') return null;
  const w = win.innerWidth;
  const h = win.innerHeight;
  if (!w || !h || w < 40 || h < 40) return null;

  const samplePoints: Array<[number, number]> = [
    [Math.min(16, w * 0.05), h * 0.35],
    [Math.max(w - 16, w * 0.95), h * 0.35],
    [Math.min(16, w * 0.05), h * 0.7],
    [Math.max(w - 16, w * 0.95), h * 0.7],
    [w * 0.5, h * 0.5],
  ];

  let darkVotes = 0;
  let lightVotes = 0;

  for (const [x, y] of samplePoints) {
    try {
      const stack = doc.elementsFromPoint(x, y);
      let luminance = 0;
      let uncovered = 1;
      for (const el of stack) {
        const bg = getBackgroundColor(doc, el);
        if (!bg) continue;
        luminance += uncovered * bg.a * getLuminance(bg);
        uncovered *= 1 - bg.a;
        if (uncovered <= 0.02) {
          if (luminance / (1 - uncovered) < 0.5) {
            darkVotes++;
          } else {
            lightVotes++;
          }
          break;
        }
      }
    } catch {
      // Ignore point errors
    }
  }

  // A small widget on a transparent page can cover a sample without setting the page theme.
  if (darkVotes > samplePoints.length / 2) return 'dark';
  if (lightVotes > samplePoints.length / 2) return 'light';
  return null;
}

function detectFromAttributes(doc: Document): PageTheme | null {
  const roots = [doc.documentElement, doc.body].filter(Boolean) as Element[];
  const themeAttrs = ['data-theme', 'data-color-mode', 'data-bs-theme', 'data-mode'];

  for (const el of roots) {
    for (const attr of themeAttrs) {
      const val = el.getAttribute(attr)?.toLowerCase().trim();
      if (!val) continue;
      if (val.includes('dark') || val === 'night' || val === 'dim') return 'dark';
      if (val.includes('light') || val === 'day') return 'light';
    }
  }

  for (const el of roots) {
    const cls = el.className;
    if (typeof cls !== 'string' || !cls.trim()) continue;
    const tokens = cls.toLowerCase().split(/\s+/);
    if (tokens.some((t) => t === 'dark' || t === 'dark-mode' || t === 'theme-dark' || t === 'dark-theme')) {
      return 'dark';
    }
    if (tokens.some((t) => t === 'light' || t === 'light-mode' || t === 'theme-light' || t === 'light-theme')) {
      return 'light';
    }
  }

  return null;
}

function detectFromColorScheme(doc: Document, value?: string | null): PageTheme | null {
  const schemes = value?.trim().toLowerCase().split(/\s+/) ?? [];
  const light = schemes.includes('light');
  const dark = schemes.includes('dark');
  if (light && dark) {
    return doc.defaultView?.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  if (light) return 'light';
  if (dark) return 'dark';
  return null;
}

/**
 * Detects whether the active webpage UI is rendered in dark mode or light mode.
 * Prioritizes actual rendered viewport background luminance, then body/html backgrounds,
 * then color-scheme, theme attributes/classes, and text luminance.
 */
export function detectPageTheme(doc: Document): PageTheme {
  // 1. Sample actual rendered viewport background (most accurate on live SPA pages)
  const sampled = detectFromViewportSamples(doc);
  if (sampled) return sampled;

  // 2. Check the page canvas. A main element can be a card with its own palette.
  for (const el of [doc.body, doc.documentElement]) {
    if (!el) continue;
    const bg = getBackgroundColor(doc, el);
    if (bg && bg.a >= 0.98) {
      return getLuminance(bg) < 0.5 ? 'dark' : 'light';
    }
  }

  // 3. Check explicit CSS color-scheme on <html> or <meta name="color-scheme">
  try {
    const scheme = detectFromColorScheme(doc, doc.defaultView?.getComputedStyle(doc.documentElement).colorScheme);
    if (scheme) return scheme;
  } catch {
    // Ignore
  }

  const metaScheme = detectFromColorScheme(doc, doc.querySelector('meta[name="color-scheme"]')?.getAttribute('content'));
  if (metaScheme) return metaScheme;

  // 4. Check explicit dark/light DOM attributes or root classes
  const attrTheme = detectFromAttributes(doc);
  if (attrTheme) return attrTheme;

  // 5. Check computed body text color (light text implies dark canvas)
  if (doc.body) {
    try {
      const fgStr =
        doc.defaultView?.getComputedStyle?.(doc.body)?.color || (doc.body as HTMLElement).style?.color;
      const fg = parseCssColor(fgStr, doc);
      if (fg && fg.a >= 0.5 && getLuminance(fg) > 0.65) {
        return 'dark';
      }
    } catch {
      // Ignore
    }
  }

  // Default browser canvas is light
  return 'light';
}
