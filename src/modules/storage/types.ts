import type { DocumentChunk } from '../chunking/types';
import type { ExtractedPage } from '../extraction/types';
import type { ChatMessage } from '../chat/types';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface UserSettings {
  apiKey: string;
  model: string;
  theme: ThemePreference;
  privacyAccepted: boolean;
  autoExtractOnTabChange: boolean;
}

export interface StoredPageRecord {
  url: string;
  page: ExtractedPage;
  chunks: DocumentChunk[];
  updatedAt: number;
}

export interface StoredChatSession {
  url: string;
  pageTitle: string;
  messages: ChatMessage[];
  updatedAt: number;
}

export interface StorageStats {
  cachedPages: number;
  savedChats: number;
  totalMessages: number;
}

