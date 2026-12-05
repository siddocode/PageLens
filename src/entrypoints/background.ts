import type { ExtractionErrorCode, PageTheme } from '../modules/extraction/types';
import { classifyTabUrl } from '../modules/extraction/url';
import type {
  ActiveTabInfo,
  BackgroundEvent,
  ExtractActiveTabPayload,
  HighlightResult,
  RuntimeRequest,
  RuntimeResponse,
} from '../modules/messaging/protocol';

async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tabs[0];
}

async function ensureContentScript(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content-scripts/content.js'],
  });
}

async function sendToTabWithInjection<T>(
  tabId: number,
  message: RuntimeRequest,
): Promise<RuntimeResponse<T>> {
  try {
    const res = (await chrome.tabs.sendMessage(tabId, message)) as RuntimeResponse<T> | undefined;
    if (res) return res;
  } catch {
    // Content script likely not injected yet; inject on demand
  }

  try {
    await ensureContentScript(tabId);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isPermissionError =
      /cannot access|missing host permission|extensions gallery|chrome:\/\//i.test(msg);
    const code: ExtractionErrorCode = isPermissionError ? 'PERMISSION_DENIED' : 'EXTRACTION_FAILED';
    return {
      ok: false,
      code,
      error: isPermissionError
        ? 'Click the PageLens AI toolbar icon on this tab to grant page access, or enable automatic tab access in Settings.'
        : `Unable to attach to this page: ${msg}`,
    };
  }

  try {
    const res = (await chrome.tabs.sendMessage(tabId, message)) as RuntimeResponse<T> | undefined;
    if (!res) {
      return {
        ok: false,
        code: 'EXTRACTION_FAILED',
        error: 'The page did not respond to extraction.',
      };
    }
    return res;
  } catch (err) {
    return {
      ok: false,
      code: 'EXTRACTION_FAILED',
      error: err instanceof Error ? err.message : 'Failed to communicate with page script.',
    };
  }
}

function broadcastTabChanged(event: BackgroundEvent): void {
  chrome.runtime.sendMessage(event).catch(() => {
    // Side panel is closed; safe to ignore
  });
}

export default defineBackground(() => {
  // Open side panel automatically when the user clicks the extension icon
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
      // Ignore if unsupported
    });
  }

  chrome.tabs.onActivated.addListener(async ({ tabId }) => {
    try {
      const tab = await chrome.tabs.get(tabId);
      broadcastTabChanged({
        type: 'TAB_CHANGED',
        tabId,
        url: tab.url,
        title: tab.title,
      });
    } catch {
      broadcastTabChanged({ type: 'TAB_CHANGED', tabId });
    }
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (tab.active && (changeInfo.status === 'complete' || changeInfo.url)) {
      broadcastTabChanged({
        type: 'TAB_CHANGED',
        tabId,
        url: tab.url,
        title: tab.title,
      });
    }
  });

  chrome.runtime.onMessage.addListener(
    (
      message: RuntimeRequest | BackgroundEvent,
      _sender,
      sendResponse: (response: RuntimeResponse<unknown>) => void,
    ) => {
      if (message.type === 'PAGE_CONTENT_UPDATED' || message.type === 'PAGE_THEME_CHANGED') {
        return false;
      }
      (async () => {
        if (message.type === 'GET_ACTIVE_TAB_INFO') {
          const tab = await getActiveTab();
          if (!tab?.id) {
            sendResponse({
              ok: false,
              code: 'NO_ACTIVE_TAB',
              error: 'No active browser tab found.',
            });
            return;
          }
          const check = classifyTabUrl(tab.url);
          const info: ActiveTabInfo = {
            tabId: tab.id,
            url: tab.url ?? '',
            title: tab.title ?? 'Untitled Page',
            favIconUrl: tab.favIconUrl,
            isSupported: check.isSupported,
            unsupportedReason: check.reason,
          };
          sendResponse({ ok: true, data: info });
          return;
        }

        if (message.type === 'GET_ACTIVE_TAB_THEME') {
          const tab = await getActiveTab();
          if (!tab?.id) {
            sendResponse({
              ok: false,
              code: 'NO_ACTIVE_TAB',
              error: 'No active browser tab found.',
            });
            return;
          }
          if (tab.url && !classifyTabUrl(tab.url).isSupported) {
            sendResponse({
              ok: false,
              code: 'UNSUPPORTED_PAGE',
              error: 'Unsupported page.',
            });
            return;
          }
          const res = await sendToTabWithInjection<PageTheme>(tab.id, {
            type: 'GET_PAGE_THEME',
          });
          sendResponse(res);
          return;
        }

        if (message.type === 'EXTRACT_ACTIVE_TAB') {
          const tab = await getActiveTab();
          if (!tab?.id) {
            sendResponse({
              ok: false,
              code: 'NO_ACTIVE_TAB',
              error: 'No active browser tab found.',
            });
            return;
          }

          if (tab.url) {
            const check = classifyTabUrl(tab.url);
            if (!check.isSupported) {
              sendResponse({
                ok: false,
                code: 'UNSUPPORTED_PAGE',
                error: check.reason ?? 'This page is not supported.',
              });
              return;
            }
          }

          const res = await sendToTabWithInjection<ExtractActiveTabPayload['page']>(tab.id, {
            type: 'EXTRACT_PAGE_CONTENT',
          });

          if (!res.ok) {
            sendResponse(res);
            return;
          }

          const page = {
            ...res.data,
            favIconUrl: tab.favIconUrl ?? res.data.favIconUrl,
          };

          sendResponse({
            ok: true,
            data: { tabId: tab.id, page } satisfies ExtractActiveTabPayload,
          });
          return;
        }

        if (message.type === 'HIGHLIGHT_CITATION') {
          const res = await sendToTabWithInjection<HighlightResult>(message.tabId, {
            type: 'HIGHLIGHT_SECTION',
            sectionId: message.sectionId,
            quote: message.quote,
          });
          sendResponse(res);
          return;
        }

        sendResponse({ ok: false, error: 'Unsupported message type.' });
      })();

      return true; // Keep message channel open for async response
    },
  );
});
