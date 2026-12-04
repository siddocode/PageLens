export interface DocumentChunk {
  /** Deterministic citation label exposed to the LLM and UI, e.g., "S1", "S2" */
  sourceId: string;
  /** Zero-based chunk index in document order */
  index: number;
  /** Heading under which this chunk appears */
  heading: string;
  /** Primary live DOM data-pagelens-id for scroll-and-highlight navigation */
  primarySectionId: string;
  /** All underlying PageSection IDs merged into this chunk */
  sectionIds: string[];
  /** Chunk text content */
  text: string;
  /** Short snippet for tooltips and text-match fallback */
  excerpt: string;
  /** Approximate word count */
  wordCount: number;
}

export interface ChunkingOptions {
  /** Target words per chunk (default: 220) */
  targetWords?: number;
  /** Hard maximum words per chunk before splitting (default: 320) */
  maxWords?: number;
}

