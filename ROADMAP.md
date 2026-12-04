# Development Roadmap — PageLens AI

This roadmap follows an incremental, verified delivery plan across 7 phases. No feature is marked complete until implemented, built, and verified.

---

## Phase 1: Extension Setup & Side Panel Shell
- Initialize WXT + React + TypeScript + Tailwind CSS project with Manifest V3 configuration.
- Configure minimal permissions (`sidePanel`, `activeTab`, `scripting`, `storage`, Gemini host permission).
- Implement background service worker to open the side panel on extension icon click and track active tab changes.
- Build the premium, narrow-viewport Side Panel layout shell (Header, Context Bar, Quick Actions, Chat Area, Input Footer, Settings Drawer/View) with light and dark theme support.
- **Exit Criteria**: `pnpm build` produces a valid Chrome MV3 extension in `.output/chrome-mv3/` with zero TypeScript errors.

## Phase 2: Webpage Extraction Pipeline
- Integrate `@mozilla/readability` as the primary content extractor.
- Implement DOM cleaner (removes nav, ads, footers, scripts, styles, hidden elements) while preserving headings, paragraphs, lists, and tables.
- Tag original DOM elements with stable `data-pagelens-id` attributes during extraction for reliable citation jump-back.
- Implement heuristic fallback extraction when Readability returns null or low-content results, plus dynamic-content settle wait for SPAs.
- Handle unsupported pages (`chrome://`, web store, blank/empty pages, permission-required tabs) with clear status messages.
- **Exit Criteria**: Unit tests pass across news articles, technical docs, blogs, government sites, long-form articles, e-commerce pages, and unsupported pages.

## Phase 3: Gemini Developer API Integration
- Design modular `AIProvider` interface in `src/modules/ai/`.
- Implement `GeminiProvider` calling the Gemini Developer API REST SSE streaming endpoint (`:streamGenerateContent?alt=sse`) using the `x-goog-api-key` header.
- Support user-selectable Gemini Flash models (e.g., `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.0-flash`) without silent model/provider switching.
- Implement structured error classification for invalid API keys (400/401/403), rate limits / quota exhaustion (429), model not found (404), server errors (5xx), network offline, and user abort.
- **Exit Criteria**: Unit tests verify SSE stream parsing, chunk aggregation, abort handling, and all error mappings.

## Phase 4: Chat Functionality & Streaming UI
- Implement prompt-injection-resistant system prompt and quick action templates (Summarize, Explain simply, Key takeaways, Explain technical terms, Find specific info).
- Build streaming chat manager with conversation history, abort/stop generation, copy response, regenerate last answer, and clear chat history.
- Build Markdown renderer with clean typography, code block formatting + copy button, and narrow side-panel responsiveness.
- **Exit Criteria**: Full chat lifecycle works end-to-end with live token streaming, error banners, and quick actions.

## Phase 5: Retrieval (BM25 RAG) & Citation Highlighting
- Implement section-aware document chunker preserving heading hierarchy, paragraph references, and stable `S#` source IDs.
- Implement lightweight BM25 retriever with heading weight boost and automatic full-context mode for shorter pages.
- Implement citation parser & validator that maps `[S#]` references strictly to real chunks (never fabricating references).
- Implement content-script citation highlighter that scrolls to and smoothly highlights the cited paragraph on the live webpage (with text-match fallback if DOM mutated).
- **Exit Criteria**: Unit tests verify chunk boundaries, BM25 ranking relevance, citation validation, and anti-fabrication filtering.

## Phase 6: Settings, Storage & Privacy
- Build IndexedDB persistence layer for extracted pages, chunks, and per-URL chat histories.
- Build `chrome.storage.local` settings layer for BYOK API key, model selection, theme (system/light/dark), and privacy disclosure acknowledgement.
- Build Settings view with API key visibility toggle, connection test button, privacy & free-tier data handling disclosure, storage usage stats, and one-click "Clear all stored data".
- Ensure no data is sent to Google until the user configures their Gemini API key and acknowledges the privacy notice.
- **Exit Criteria**: Settings persist across side panel reloads; clearing data wipes both IndexedDB and local settings cleanly.

## Phase 7: Testing, Verification & Optimization
- Run comprehensive Vitest test suite covering extraction (6+ realistic webpage archetypes + unsupported pages), chunking, BM25 retrieval, citations, prompt safety, and Gemini API error handling.
- Run TypeScript strict typecheck (`tsc --noEmit`) and production WXT build (`pnpm build`).
- Audit bundle size, manifest permissions, and console output (verify zero API key leaks).
- Verify the built extension manifest and assets in `.output/chrome-mv3/`.
- **Exit Criteria**: All automated tests pass, production MV3 build succeeds cleanly, and manual Chrome loading instructions are documented.

