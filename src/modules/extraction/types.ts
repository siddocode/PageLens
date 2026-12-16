export type ExtractionMethod = 'readability' | 'fallback';

export type PageTheme = 'light' | 'dark';

export type ExtractionErrorCode =
  | 'UNSUPPORTED_PAGE'
  | 'PERMISSION_DENIED'
  | 'EMPTY_CONTENT'
  | 'EXTRACTION_FAILED'
  | 'NO_ACTIVE_TAB';

export type SectionElementType =
  | 'heading'
  | 'paragraph'
  | 'list'
  | 'table'
  | 'blockquote'
  | 'code';

export interface PageSection {
  /** Deterministic DOM reference ID (e.g., "sec-0", "sec-1") */
  id: string;
  /** Nearest preceding heading text (or page title if before first heading) */
  heading: string;
  /** Heading hierarchy level (1-6) if applicable */
  headingLevel?: number;
  /** Structural block type */
  type: SectionElementType;
  /** Clean text content of this block */
  text: string;
  /** Approximate word count */
  wordCount: number;
  /** Original index in document order */
  order: number;
}

export interface ContactRow {
  id: string;
  name: string;
  phones: string[];
  emails: string[];
  addresses: string[];
  websites: string[];
  details: string[];
  inDialog: boolean;
}

export interface ExtractedPage {
  contacts?: ContactRow[];
  url: string;
  domain: string;
  title: string;
  byline?: string;
  excerpt?: string;
  siteName?: string;
  favIconUrl?: string;
  /** Detected UI theme of the webpage (light or dark) */
  pageTheme?: PageTheme;
  extractedAt: number;
  method: ExtractionMethod;
  wordCount: number;
  charCount: number;
  headings: string[];
  sections: PageSection[];
  /** Concatenated clean text for quick inspection or full-context mode */
  fullText: string;
}

export type ExtractionStatus =
  | { state: 'idle' }
  | { state: 'extracting' }
  | { state: 'ready'; page: ExtractedPage }
  | { state: 'error'; message: string; code?: ExtractionErrorCode };

