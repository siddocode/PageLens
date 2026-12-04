import type { DocumentChunk } from '../chunking/types';

export interface RetrievedChunk {
  chunk: DocumentChunk;
  score: number;
}

export interface RetrievalOptions {
  topK?: number;
  maxWords?: number;
}

export interface RetrievalEngine {
  readonly name: string;
  index(chunks: DocumentChunk[]): void;
  search(query: string, options?: RetrievalOptions): RetrievedChunk[];
}

export type ContextSelectionMode = 'full' | 'retrieved';

export interface SelectedContext {
  mode: ContextSelectionMode;
  chunks: DocumentChunk[];
  totalPageChunks: number;
  selectedWords: number;
}

