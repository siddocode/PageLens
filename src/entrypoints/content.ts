import { highlightSectionInDocument } from '../modules/citations/highlighter';
import { extractPageFromDocument } from '../modules/extraction';
import type {
  BackgroundEvent,
  RuntimeRequest,
  RuntimeResponse,
} from '../modules/messaging/protocol';

export default defineContentScript({
  registration: 'runtime',
  main() {
    const w = window as unknown as { __pagelensListenerRegistered?: boolean };
    if (w.__pagelensListenerRegistered) return;
    w.__pagelensListenerRegistered = true;

    let lastObservedTextLength = (document.body?.innerText ?? '').length;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    // Watch for dynamic page expansions (accordions, "Expand all", infinite scroll, SPA tab switches)
    if (typeof MutationObserver !== 'undefined' && document.body) {
      const observer = new MutationObserver(() => {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          const currentLen = (document.body?.innerText ?? '').length;
          if (Math.abs(currentLen - lastObservedTextLength) >= 60) {
            lastObservedTextLength = currentLen;
            const event: BackgroundEvent = {
              type: 'PAGE_CONTENT_UPDATED',
              url: window.location.href,
            };
            chrome.runtime.sendMessage(event).catch(() => {
              // Side panel is closed; safe to ignore
            });
          }
        }, 650);
      });

      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['open', 'hidden', 'aria-expanded', 'data-state'],
      });
    }

    chrome.runtime.onMessage.addListener(
      (
        message: RuntimeRequest,
        _sender,
        sendResponse: (response: RuntimeResponse<unknown>) => void,
      ) => {
        if (message.type === 'EXTRACT_PAGE_CONTENT') {
          lastObservedTextLength = (document.body?.innerText ?? '').length;
          extractPageFromDocument(document, window.location.href)
            .then((outcome) => {
              if (outcome.ok) {
                sendResponse({ ok: true, data: outcome.page });
              } else {
                sendResponse({ ok: false, error: outcome.error, code: outcome.code });
              }
            })
            .catch((err) => {
              sendResponse({
                ok: false,
                code: 'EXTRACTION_FAILED',
                error: err instanceof Error ? err.message : 'Unexpected extraction error.',
              });
            });
          return true;
        }

        if (message.type === 'HIGHLIGHT_SECTION') {
          const result = highlightSectionInDocument(document, message.sectionId, message.quote);
          sendResponse({ ok: true, data: result });
          return true;
        }

        return false;
      },
    );
  },
});
