import type { CitationRef } from '../citations/types';
import type { ContextSelectionMode } from '../retrieval/types';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  citations?: CitationRef[];
  contextMode?: ContextSelectionMode;
  contextChunksUsed?: number;
  isStreaming?: boolean;
  error?: string;
  localExport?: boolean;
}

