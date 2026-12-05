import { highlightSectionInDocument } from '../modules/citations/highlighter';
import { extractPageFromDocument } from '../modules/extraction';
import { detectPageTheme } from '../modules/extraction/theme';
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
    let lastObservedTheme = detectPageTheme(document);
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let themeDebounceTimer: ReturnType<typeof setTimeout> | null = null;

    const notifyThemeIfChanged = () => {
      if (themeDebounceTimer !== null) return;
      themeDebounceTimer = setTimeout(() => {
        themeDebounceTimer = null;
        const nextTheme = detectPageTheme(document);
        if (nextTheme !== lastObservedTheme) {
          lastObservedTheme = nextTheme;
          const event: BackgroundEvent = { type: 'PAGE_THEME_CHANGED' };
          chrome.runtime.sendMessage(event).catch(() => {
            // Side panel is closed; safe to ignore
          });
        }
      }, 150);
    };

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

    // App shells can switch themes through classes or CSS variables on nested elements.
    if (typeof MutationObserver !== 'undefined' && document.documentElement) {
      const themeObserver = new MutationObserver(notifyThemeIfChanged);
      themeObserver.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class', 'style', 'data-theme', 'data-color-mode', 'data-bs-theme', 'data-mode'],
      });
    }

    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', notifyThemeIfChanged);
    document.addEventListener('transitionend', (event) => {
      if (event.propertyName === 'background-color' || event.propertyName === 'color') {
        notifyThemeIfChanged();
      }
    });

    chrome.runtime.onMessage.addListener(
      (
        message: RuntimeRequest,
        _sender,
        sendResponse: (response: RuntimeResponse<unknown>) => void,
      ) => {
        if (message.type === 'GET_PAGE_THEME') {
          const theme = detectPageTheme(document);
          lastObservedTheme = theme;
          sendResponse({ ok: true, data: theme });
          return true;
        }

        if (message.type === 'EXTRACT_PAGE_CONTENT') {
          lastObservedTextLength = (document.body?.innerText ?? '').length;
          extractPageFromDocument(document, window.location.href)
            .then((outcome) => {
              if (outcome.ok) {
                sendResponse({ ok: true, data: outcome.page });
              } else {
                sendResponse({
                  ok: false,
                  error: outcome.error,
                  code: outcome.code,
                  pageTheme: outcome.pageTheme,
                });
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
