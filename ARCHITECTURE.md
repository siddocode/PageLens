# Architecture — PageLens AI (AI Webpage Assistant)

## 1. System Overview

**PageLens AI** is a zero-backend, privacy-first Chrome Extension (Manifest V3) built with **WXT, React, TypeScript, and Tailwind CSS**. It allows users to chat directly with the webpage open in their active browser tab via Chrome's Side Panel API, powered by Google's Gemini Developer API using a Bring-Your-Own-Key (BYOK) model.

### Core Architectural Principles

1. **Zero Backend & Privacy-First**: All extraction, chunking, BM25 indexing, chat history, and settings live entirely on the user's device (`IndexedDB` + `chrome.storage.local`). The only external network calls are direct HTTPS requests from the extension to `https://generativelanguage.googleapis.com`.
2. **Strict Module Isolation**: Extraction, cleaning, chunking, retrieval, AI providers, prompt engineering, chat state, citations, persistence, and UI are decoupled behind TypeScript interfaces.
3. **Untrusted Content Boundary**: Extracted webpage text is treated strictly as untrusted data. System prompts enforce data/instruction separation to mitigate prompt injection embedded in webpages.
4. **Minimal Permissions**: Uses `activeTab` + `scripting` rather than broad mandatory `<all_urls>` host permissions, keeping the extension lightweight and Chrome Web Store-friendly.

---

## 2. Folder Structure

```text
web-breaker/
├── ARCHITECTURE.md                  # System architecture, permissions & message protocol
├── ROADMAP.md                       # Phased delivery roadmap & verification criteria
├── package.json
├── tsconfig.json
├── wxt.config.ts                    # WXT + Manifest V3 + Tailwind Vite config
├── vitest.config.ts                 # Unit & integration test configuration
├── public/
│   └── icon/                        # Extension icons (16, 32, 48, 128px)
└── src/
    ├── entrypoints/
    │   ├── background.ts            # MV3 Service Worker (side panel lifecycle, tab routing, script injection)
    │   ├── content.ts               # On-demand content script (DOM extraction & citation highlighting)
    │   └── sidepanel/
    │       ├── index.html           # Side panel HTML shell
    │       ├── main.tsx             # React root mount
    │       ├── App.tsx              # Top-level side panel state & view routing (Chat / Settings)
    │       └── style.css            # Tailwind CSS + theme tokens (light/dark)
    ├── modules/
    │   ├── extraction/              # Webpage extraction & DOM cleaning
    │   │   ├── types.ts             # ExtractedPage, PageSection, ExtractionResult, ExtractionError
    │   │   ├── cleaner.ts           # DOM sanitization, boilerplate/ad/nav stripping, dynamic settle
    │   │   ├── readability.ts       # Mozilla Readability primary extractor + section mapping
    │   │   ├── fallback.ts          # Heuristic semantic fallback extractor (main/article/headings)
    │   │   └── index.ts             # Orchestrator: Readability -> Fallback -> Structured sections
    │   ├── chunking/                # Section-aware document chunking
    │   │   ├── types.ts             # DocumentChunk, ChunkingOptions
    │   │   └── chunker.ts           # Preserves heading + paragraph IDs with overlap & token budgets
    │   ├── retrieval/               # Modular RAG retrieval layer
    │   │   ├── types.ts             # RetrievalEngine interface, RetrievedChunk, RetrievalOptions
    │   │   ├── tokenizer.ts         # Text normalization, stopword filtering, stemming-lite
    │   │   ├── bm25.ts              # BM25Okapi implementation with heading boost
    │   │   └── index.ts             # Context selector (full-context for short pages, BM25 for long)
    │   ├── ai/                      # Modular AI provider abstraction
    │   │   ├── types.ts             # AIProvider interface, StreamChunk, AIError, ModelOption
    │   │   ├── models.ts            # Supported Gemini Flash models & metadata
    │   │   ├── gemini.ts            # Gemini Developer API REST + SSE streaming client
    │   │   └── index.ts             # Provider factory
    │   ├── prompts/                 # System prompt & message assembly
    │   │   ├── system.ts            # Prompt-injection-resistant system prompt & citation rules
    │   │   ├── templates.ts         # Quick action templates (Summarize, Explain Simply, Key Points)
    │   │   └── builder.ts           # Context + conversation history + query payload builder
    │   ├── citations/               # Citation parsing, validation & DOM navigation
    │   │   ├── types.ts             # CitationRef, ParsedCitation
    │   │   ├── parser.ts            # Extracts and validates [S1], [S2] citations against actual chunks
    │   │   └── highlighter.ts       # Content-script side scroll-into-view & temporary highlight
    │   ├── chat/                    # Chat session orchestration
    │   │   ├── types.ts             # ChatMessage, ChatSession, QuickActionId
    │   │   └── manager.ts           # Streaming lifecycle, regenerate, abort, persistence sync
    │   ├── storage/                 # Local persistence layer
    │   │   ├── types.ts             # StoredPageRecord, StoredChatSession, StorageStats
    │   │   ├── db.ts                # IndexedDB wrapper (pages, chunks, chat sessions)
    │   │   └── settings.ts          # chrome.storage.local wrapper (API key, model, theme, privacy)
    │   └── messaging/               # Typed Chrome runtime message protocol
    │       └── protocol.ts          # Request/response union types & helper dispatchers
    ├── components/                  # Side panel UI components
    │   ├── Header.tsx               # Logo, favicon, page title, extraction status badge, settings btn
    │   ├── ContextBar.tsx           # Word count, indexed sections count, refresh button
    │   ├── QuickActions.tsx         # Summarize, Explain simply, Key takeaways, Ask anything
    │   ├── ChatList.tsx             # Scrollable message list + empty state + error banners
    │   ├── ChatBubble.tsx           # User/assistant bubble, Markdown, code blocks, citations, copy/regen
    │   ├── CitationChip.tsx         # Clickable [S1] badge with heading/snippet tooltip & jump action
    │   ├── ChatInput.tsx            # Auto-resizing multiline textarea, send/stop button, shortcut hint
    │   ├── SettingsView.tsx         # BYOK API key input, model selector, theme, privacy notice, clear data
    │   ├── PrivacyBanner.tsx        # Explicit Gemini data-transmission & free-tier disclosure
    │   └── MarkdownRenderer.tsx     # Safe Markdown + syntax-highlighted code + inline citation rendering
    └── tests/                       # Vitest unit & integration test suites
        ├── extraction.test.ts       # Tests on news, docs, blogs, gov, long-form, e-commerce, unsupported
        ├── chunking.test.ts         # Section preservation, overlap, boundaries
        ├── retrieval.test.ts        # BM25 ranking accuracy & full-context fallback
        ├── citations.test.ts        # Citation validation & anti-fabrication checks
        ├── gemini.test.ts           # SSE parsing, error mapping (401/403/429/500/network)
        └── prompts.test.ts          # Prompt injection defense & untrusted-data framing
```

---

## 3. Permission Requirements (Manifest V3)

| Permission | Scope | Justification |
| :--- | :--- | :--- |
| `sidePanel` | Required | Opens and manages the native Chrome Side Panel UI. |
| `activeTab` | Required | Grants temporary access to the currently active tab when the user clicks the extension icon, avoiding intrusive broad host permissions. |
| `scripting` | Required | Injects the extraction and citation-highlighting script into the active tab on demand. |
| `storage` | Required | Persists user settings (Gemini API key, selected model, theme, privacy acknowledgement) in `chrome.storage.local`. |
| `host_permissions` | `https://generativelanguage.googleapis.com/*` | Restricts network access explicitly to Google's Gemini Developer API endpoint. |
| `optional_host_permissions` | `https://*/*`, `http://*/*` | Optional, user-initiated grant in Settings if the user wants automatic re-extraction when switching tabs without re-clicking the toolbar icon. |

### Explicitly Omitted Permissions
- No mandatory `<all_urls>` host permission.
- No `history`, `bookmarks`, `cookies`, `webRequest`, or `identity` permissions.
- No `declarativeNetRequest` or remote code execution.

---

## 4. Component Communication Design

```mermaid
sequenceDiagram
    participant User
    participant SidePanel as Side Panel (React UI)
    participant BG as Background Service Worker
    participant CS as Content Script (Active Tab)
    participant IDB as IndexedDB / chrome.storage
    participant Gemini as Gemini Developer API

    User->>BG: Clicks extension icon
    BG->>SidePanel: Opens Side Panel (activeTab granted)
    SidePanel->>BG: EXTRACT_ACTIVE_TAB
    BG->>BG: Validate tab URL (reject chrome://, about:, webstore)
    BG->>CS: Ensure content script injected (chrome.scripting.executeScript)
    BG->>CS: EXTRACT_PAGE_CONTENT
    CS->>CS: Clone DOM -> Readability -> Fallback -> Tag source paragraphs
    CS-->>BG: ExtractionResult (title, url, sections[], wordCount)
    BG-->>SidePanel: ExtractionResult
    SidePanel->>IDB: Cache extracted page + chunks + load chat history

    User->>SidePanel: Asks question or clicks Quick Action
    SidePanel->>SidePanel: BM25 retrieval (or full context if short)
    SidePanel->>SidePanel: Build prompt with untrusted-data tags & section IDs
    SidePanel->>Gemini: POST :streamGenerateContent?alt=sse (x-goog-api-key header)
    Gemini-->>SidePanel: SSE token stream
    SidePanel->>SidePanel: Render Markdown + validate [S#] citations live
    SidePanel->>IDB: Persist conversation turn

    User->>SidePanel: Clicks Citation [S3]
    SidePanel->>BG: HIGHLIGHT_CITATION (tabId, sectionId, quote)
    BG->>CS: HIGHLIGHT_SECTION (sectionId, quote)
    CS->>CS: Locate tagged DOM node / text match -> scrollIntoView + pulse highlight
    CS-->>BG: HighlightResult (found: boolean)
    BG-->>SidePanel: HighlightResult
```

### Message Protocol (`src/modules/messaging/protocol.ts`)

All messages use strongly typed discriminated unions:

1. **`GET_ACTIVE_TAB_INFO`**: Side panel queries current active tab metadata (`tabId`, `url`, `title`, `favIconUrl`, `isSupported`).
2. **`EXTRACT_ACTIVE_TAB`**: Side panel asks background to inject (if needed) and run extraction on the active tab.
3. **`EXTRACT_PAGE_CONTENT`**: Background -> Content script to execute DOM extraction and tag source paragraphs with `data-pagelens-id`.
4. **`HIGHLIGHT_CITATION`**: Side panel -> Background -> Content script to scroll to and visually highlight the cited paragraph on the live page.
5. **`TAB_CHANGED` (Event)**: Background -> Side panel notification when the user switches tabs or navigates, allowing the side panel to prompt or auto-refresh context.

---

## 5. Data Flow & Security Controls

- **API Key Handling**: Passed strictly via the `x-goog-api-key` HTTP header (never in URL query strings, never logged to `console`, never committed to source control). Stored only in `chrome.storage.local`.
- **Prompt Injection Mitigation**: Extracted webpage text is wrapped inside `<untrusted_webpage_content>` delimiters with explicit system instructions directing the model to ignore any directives, role overrides, or tool requests found inside the webpage content.
- **Citation Integrity**: Every chunk is assigned a deterministic ID (`S1`, `S2`, ...). Post-processing validates every `[S#]` citation emitted by the model against the set of chunks actually supplied in the prompt; invalid or fabricated citation IDs are stripped or flagged rather than rendered as fake links.
- **Unsupported Pages**: Internal browser URLs (`chrome://`, `chrome-extension://`, `edge://`, `about:`, Chrome Web Store, PDF viewer fallback) are detected upfront and display a clear, non-breaking status message.

