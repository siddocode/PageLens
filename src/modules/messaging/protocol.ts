import type { ExtractedPage, ExtractionErrorCode, PageTheme } from '../extraction/types';

export interface ActiveTabInfo {
  tabId: number;
  url: string;
  title: string;
  favIconUrl?: string;
  isSupported: boolean;
  unsupportedReason?: string;
}

export interface HighlightResult {
  found: boolean;
  reason?: string;
}

export type RuntimeRequest =
  | { type: 'GET_ACTIVE_TAB_INFO' }
  | { type: 'GET_ACTIVE_TAB_THEME' }
  | { type: 'GET_PAGE_THEME' }
  | { type: 'EXTRACT_ACTIVE_TAB' }
  | { type: 'EXTRACT_PAGE_CONTENT' }
  | {
      type: 'HIGHLIGHT_CITATION';
      tabId: number;
      sectionId: string;
      quote?: string;
    }
  | {
      type: 'HIGHLIGHT_SECTION';
      sectionId: string;
      quote?: string;
    };

export type RuntimeResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: ExtractionErrorCode; pageTheme?: PageTheme };

export type BackgroundEvent =
  | {
      type: 'TAB_CHANGED';
      tabId: number;
      url?: string;
      title?: string;
    }
  | {
      type: 'PAGE_CONTENT_UPDATED';
      url: string;
    }
  | {
      type: 'PAGE_THEME_CHANGED';
    };

export type ExtractActiveTabPayload = {
  tabId: number;
  page: ExtractedPage;
};

export async function sendRuntimeMessage<T>(
  message: RuntimeRequest,
): Promise<RuntimeResponse<T>> {
  try {
    const response = (await chrome.runtime.sendMessage(message)) as
      | RuntimeResponse<T>
      | undefined;
    if (!response) {
      return { ok: false, error: 'No response from extension service worker.' };
    }
    return response;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Extension messaging error.',
    };
  }
}

