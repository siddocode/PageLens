# PageLens AI — Compact Codebase Map (Agent Context)

**What it is:** Privacy-first, zero-backend Manifest V3 browser extension (Chrome/Brave/Edge/etc.) that lets users chat with the active webpage in the native Side Panel using their own Google Gemini API key (BYOK), with BM25 RAG, streaming SSE, clickable source citations that highlight text on the live page, and local daily quota tracking.

**Stack:** WXT (`0.20`) + React `19` + TypeScript `5.8` (strict + `noUncheckedIndexedAccess`) + Tailwind CSS v4 (`@tailwindcss/vite`) + `@mozilla/readability` + `react-markdown` + `remark-gfm` + `lucide-react` + Vitest (`jsdom`).

---

## 1. Runtime Architecture (3 Browser Contexts)

```text
[Side Panel: React UI]  <--chrome.runtime.sendMessage-->  [Background Service Worker]  <--chrome.tabs.sendMessage-->  [Content Script: Active Tab]
   src/entrypoints/                                         src/entrypoints/                                            src/entrypoints/
   sidepanel/App.tsx                                        background.ts                                               content.ts
        |                                                                                                                    |
        +---> IndexedDB (pages, chats) & chrome.storage.local (settings, usage)                                              +---> Live DOM (Readability,
        +---> HTTPS SSE to generativelanguage.googleapis.com/v1beta                                                                 data-pagelens-id, highlight)
```

### Typed Message Protocol (`src/modules/messaging/protocol.ts`)
- **Requests (`RuntimeRequest`):**
  - `GET_ACTIVE_TAB_INFO` (SidePanel -> BG): returns `ActiveTabInfo` (`tabId, url, title, favIconUrl, isSupported, unsupportedReason`).
  - `EXTRACT_ACTIVE_TAB` (SidePanel -> BG): BG validates URL via `classifyTabUrl()`, injects `content-scripts/content.js` on demand via `chrome.scripting.executeScript`, forwards `EXTRACT_PAGE_CONTENT` to tab.
  - `EXTRACT_PAGE_CONTENT` (BG -> Content): runs `extractPageFromDocument()`, returns `ExtractedPage`.
  - `HIGHLIGHT_CITATION` (SidePanel -> BG) -> `HIGHLIGHT_SECTION` (BG -> Content): scrolls to & pulses cited element.
- **Broadcast Events (`BackgroundEvent`):**
  - `TAB_CHANGED` (BG -> SidePanel): fired on `tabs.onActivated` and `tabs.onUpdated` (`complete` or `url` change).
  - `PAGE_CONTENT_UPDATED` (Content -> SidePanel): `MutationObserver` in `content.ts` debounced `650ms`, triggers silent re-extraction when `document.body.innerText.length` shifts by `>= 60` chars (accordions, infinite scroll, SPA route changes).
  - `PAGE_THEME_CHANGED` (Content -> SidePanel): `MutationObserver` on `<html>`/`<body>` theme attributes (`class`, `style`, `data-theme`, `data-color-mode`, etc.), live-syncs dark/light mode when toggled on a page.

---

## 2. End-to-End Pipelines

### A. Extraction & Chunking Pipeline
1. `content.ts` -> `extractPageFromDocument(doc, url)` (`src/modules/extraction/index.ts`):
   - Waits up to `600ms` via `MutationObserver` if body has `< 40` words (`waitForDynamicContent`).
   - Tags live DOM elements (`h1-h6, p, li, table, blockquote, pre, dd, dt`) with `data-pagelens-id="sec-N"` and builds a `liveTextToId` map (`cleaner.ts`), and detects the webpage's dark/light UI theme (`detectPageTheme` in `theme.ts`, used by `App.tsx` when `settings.theme === 'system'` / Auto).
   - Runs `extractWithReadability()` on a cloned DOM (strips `NOISE_SELECTORS`, converts `<details>`/`<summary>` to expanded `<div>`/`<h3>`, removes `[hidden]` on panels with `>= 8` words).
   - If Readability yields `>= 220` words -> uses Readability. Otherwise runs `extractWithFallback()` (picks richest semantic container `main/article/[role="main"]/...`, plus leaf-`div` SPA rescue and plain-text fallback) and prefers fallback if Readability `< 35` words or fallback has `> 1.25x` Readability words.
   - Converts tables to Markdown pipes, lists/definition lists to Markdown lists, `<pre>` to fenced code blocks, deduplicates repeated boilerplate. Rejects pages with `< 8` words (`EMPTY_CONTENT`).
   - A separate live DOM pass in `extraction/contacts.ts` groups visible contact text, tel/mailto targets, postal addresses, websites and additional details by card or table row. Visible results dialogs take precedence over background directories. Contact questions refresh the active page before answering. The Contacts shortcut and matching bulk copy requests use a local TSV response, bypassing retrieval, Gemini and quota accounting. Local exports are excluded from model history. Other contact questions include contact sections in ordinary grounded retrieval.
2. `App.tsx` -> `chunkExtractedPage(page)` (`src/modules/chunking/chunker.ts`):
   - Groups non-heading `PageSection`s by heading into `DocumentChunk`s (`targetWords = 220`, `maxWords = 320`, splits long blocks by sentences then hard word slices).
   - Assigns deterministic `sourceId` (`S1`, `S2`, ...), `primarySectionId` (live DOM `data-pagelens-id`), and `excerpt` (160 chars).
   - Caches `{ url, page, chunks, updatedAt }` in IndexedDB (`pages` store, LRU pruned to `MAX_CACHED_PAGES = 30`).

### B. Retrieval, Prompting, Streaming & Citations Pipeline
1. `App.tsx` (`runPrompt`) -> `streamPageAnswer()` (`src/modules/chat/manager.ts`):
   - **Context Selection** (`src/modules/retrieval/index.ts`):
     - If `totalWords <= 1200` or `chunks.length <= 5` -> `mode: 'full'` (all chunks).
     - Else if global query (`forceGlobalCoverage` or matches `summarize|overview|key takeaways|eli5|...`) -> evenly samples chunks across start, middle, and end up to `1500` words.
     - Else -> `BM25Retriever` (`k1=1.5, b=0.75, headingBoost=2.0`, +`2.5` exact-phrase bonus, lightweight English stemmer & stopword list in `tokenizer.ts`) selects top `6` chunks within `1500` words + lead `S1` chunk, sorted back into document order.
   - **Prompt Building** (`src/modules/prompts/builder.ts` + `system.ts`):
     - Keeps last `6` history turns; truncates older assistant turns to `600` chars.
     - Wraps page metadata + `[S#]` chunks inside `<untrusted_webpage_content>...</untrusted_webpage_content>`, redacting any embedded delimiter tags via `sanitizeUntrustedText()`.
   - **Gemini SSE Streaming** (`src/modules/ai/gemini.ts`):
     - `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse` with `x-goog-api-key` header, `temperature: 0.2`, `maxOutputTokens: 2048`.
     - Maps HTTP errors to typed `AIError` codes: `INVALID_API_KEY`, `RATE_LIMITED` (per-minute + `retryAfterSeconds`), `QUOTA_EXCEEDED` (daily + `quotaLimit`), `MODEL_NOT_FOUND`, `SAFETY_BLOCKED`, `SERVER_ERROR`, `NETWORK_ERROR`, `ABORTED`.
   - **Live Citation Validation** (`src/modules/citations/parser.ts`):
     - On every streamed chunk and at completion, `sanitizeAndExtractCitations()` normalizes `[S1, S3]` -> `[S1] [S3]`, keeps only IDs present in `selected.chunks`, and strips fabricated IDs.
   - **Persistence & Quota Tracking:**
     - Saves chat history per normalized URL (hash stripped) in IndexedDB (`chats` store).
     - Updates `chrome.storage.local` daily usage (`src/modules/storage/usage.ts`, keyed by Pacific Time `America/Los_Angeles` date; default estimates: `50`/day for `*lite*`, `20`/day for others; auto-calibrates on 429 `quotaValue` or when usage exceeds estimate).

### C. Citation Click -> Live Page Highlight
- Clicking an inline superscript or source chip (`CitationChip.tsx`) triggers `HIGHLIGHT_CITATION` -> `highlightSectionInDocument()` (`src/modules/citations/highlighter.ts`):
  1. Looks up `[data-pagelens-id="..."]` on live DOM.
  2. Fallback: `findByTextFallback()` strips footnotes/punctuation and checks prefix match or `>= 55%` word overlap.
  3. Injects `@keyframes pagelensPulse` CSS once, calls `scrollIntoView({ behavior: 'smooth', block: 'center' })`, applies `.pagelens-citation-highlight` for `3.6s`.

---

## 3. Directory & File Routing Guide

| Area | Files | Key Responsibility |
| :--- | :--- | :--- |
| **Config** | `wxt.config.ts`, `package.json`, `tsconfig.json`, `vitest.config.ts` | MV3 manifest, Tailwind Vite plugin, strict TS, Vitest `jsdom` |
| **Entrypoints** | `src/entrypoints/background.ts` | Side panel auto-open, tab listeners, on-demand content script injection |
| | `src/entrypoints/content.ts` | Extraction/highlight message handler + live DOM `MutationObserver` |
| | `src/entrypoints/sidepanel/{App.tsx,main.tsx,index.html,style.css}` | Top-level React state, theme toggle, chat/settings view routing |
| **Extraction** | `src/modules/extraction/{index,cleaner,readability,fallback,url,theme,types}.ts` | URL guard, DOM tagging/cleaning, Readability + SPA fallback, webpage dark/light theme detection |
| **Chunking** | `src/modules/chunking/{chunker,types}.ts` | Heading-aware `S#` chunking (`220`/`320` word targets) |
| **Retrieval** | `src/modules/retrieval/{index,bm25,tokenizer,types}.ts` | Full-context vs global sampling vs BM25Okapi |
| **AI** | `src/modules/ai/{gemini,models,types,index}.ts` | `AIProvider` interface, `GeminiProvider` SSE client, model catalog |
| **Prompts** | `src/modules/prompts/{system,templates,builder}.ts` | Grounding/injection-defense system prompt, 4 quick actions, message builder |
| **Citations** | `src/modules/citations/{parser,highlighter,types}.ts` | `[S#]` validation/anti-fabrication & live DOM scroll/pulse |
| **Chat** | `src/modules/chat/{manager,types}.ts` | Orchestrates retrieval -> prompt -> stream -> citation sanitization |
| **Storage** | `src/modules/storage/{db,settings,usage,types}.ts` | IndexedDB (`pagelens_ai_db`), `chrome.storage.local` settings & PT daily quota |
| **Messaging** | `src/modules/messaging/protocol.ts` | Discriminated union types + `sendRuntimeMessage()` helper |
| **UI** | `src/components/{Header,ChatBubble,ChatInput,MarkdownRenderer,CitationChip,QuickActions,SettingsView}.tsx` | Active side panel components |
| **Unused UI** | `src/components/{ContextBar,PrivacyBanner}.tsx` | Legacy/unused (functionality merged into `Header.tsx` & `SettingsView.tsx`) |
| **Tests** | `src/tests/{extraction,retrieval,citations,gemini,prompts}.test.ts` | 24 Vitest tests covering all core modules |

---

## 4. "Where to Edit" Quick Lookup

- **Add/update Gemini models:** `src/modules/ai/models.ts` (and optionally `getDefaultDailyLimit` in `src/modules/storage/usage.ts`).
- **Add another AI provider (e.g., OpenAI/Anthropic):** Implement `AIProvider` in `src/modules/ai/`, wire in `createAIProvider()` (`src/modules/ai/index.ts`), update `host_permissions` in `wxt.config.ts`.
- **Tune RAG / token budget:** `FULL_CONTEXT_WORD_THRESHOLD`, `RETRIEVAL_MAX_WORDS`, `RETRIEVAL_TOP_K` in `src/modules/retrieval/index.ts`; chunk sizes in `src/modules/chunking/chunker.ts`; history cap in `src/modules/prompts/builder.ts`.
- **Add a Quick Action button:** `src/modules/prompts/templates.ts` (`QuickActionId` & `QUICK_ACTIONS`).
- **Fix webpage extraction on a specific site:** `src/modules/extraction/cleaner.ts` (`NOISE_SELECTORS`, `isElementHidden`, `extractSectionsFromContainer`) or `fallback.ts`.
- **Change system prompt / citation rules:** `src/modules/prompts/system.ts` & `src/modules/citations/parser.ts`.
- **Change UI layout / settings:** `src/entrypoints/sidepanel/App.tsx` + `src/components/`.

---

## 5. Known Gotchas & Doc Drift
- `ARCHITECTURE.md` and `ROADMAP.md` are slightly older than `src/`: they mention `ChatList.tsx`, `chunking.test.ts`, and `gemini-2.5-flash`, whereas the actual codebase uses inline message rendering in `App.tsx`, 5 test files, `usage.ts`, `url.ts`, and `gemini-3.5-flash-lite` as default model. Always trust `src/` and this map over `ARCHITECTURE.md`/`ROADMAP.md`.
- `ContextBar.tsx` and `PrivacyBanner.tsx` exist in `src/components/` but are not imported anywhere.
- `settings.ts` and `usage.ts` gracefully fall back to `localStorage` when `chrome.storage.local` is undefined (useful in tests/browser previews).
- `db.ts` normalizes URLs by stripping `#hash` so in-page anchor jumps share the same cached page and chat session.

