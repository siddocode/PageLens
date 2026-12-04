# PageLens AI — Chrome Extension (AI Webpage Assistant)

A privacy-first, zero-backend browser extension (Manifest V3) that lets you chat with any webpage in the browser Side Panel using your own Google Gemini API key (BYOK). Works on **Google Chrome, Brave, Microsoft Edge, Vivaldi, Opera, and Arc**.

## Features

- **Mozilla Readability + SPA Fallback Extraction**: Extracts clean headings, paragraphs, lists, code blocks, Markdown tables, and collapsed `<details>`/accordion panels while stripping ads, navigation, footers, and comments.
- **Live DOM Auto-Sync**: Automatically re-indexes dynamic pages when you expand sections or scroll — no manual refresh needed.
- **Lightweight BM25 RAG + Full-Context Mode**: Sends complete context for shorter pages and retrieves the most relevant sections on long pages to save tokens.
- **Clickable Source Citations**: Grounded superscript citations (`1`, `2`, `3`) that scroll to and highlight the original paragraph on the live webpage. Fabricated citations are stripped automatically.
- **Google Gemini Developer API (BYOK)**: Streaming SSE responses, selectable Gemini Flash models (`gemini-3.5-flash-lite`, `gemini-3.8-flash`, `gemini-3.7-flash`, `gemini-3.5-flash`, `gemini-flash-latest`, or custom model ID), plus a live daily quota bar and reset timer.
- **Privacy-First**: Zero backend, no user accounts, no analytics, minimal MV3 permissions (`sidePanel`, `activeTab`, `scripting`, `storage`), and one-click **Clear all** data.

---

## Local Setup (After Cloning)

### Prerequisites
- [Node.js](https://nodejs.org/) v20+
- [pnpm](https://pnpm.io/) (`npm install -g pnpm`)
- A Chromium-based browser (**Chrome**, **Brave**, **Edge**, etc.)
- Your own free **Google Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey)

### 1. Clone, install, and build
```bash
git clone <your-repo-url>
cd web-breaker
pnpm install
pnpm build
```
This builds the ready-to-load extension into `.output/chrome-mv3/`.

*(You do **not** need to keep a dev server or terminal running after `pnpm build` — the extension runs 100% locally inside your browser.)*

### 2. Load the extension in your browser (one-time setup)
1. Open your browser's Extensions page:
   - **Chrome:** `chrome://extensions`
   - **Brave:** `brave://extensions`
   - **Edge:** `edge://extensions`
2. Turn **Developer mode** **ON** (top-right in Chrome/Brave, left sidebar in Edge).
3. Click **Load unpacked** and select the `.output/chrome-mv3` folder inside this project.
4. Pin **PageLens AI** to your browser toolbar from the Extensions puzzle icon.

### 3. Add your Gemini API key
1. Open any regular webpage (e.g., a Wikipedia article, blog post, or documentation page).
2. Click the **PageLens AI** toolbar icon to open the side panel.
3. Click the **Settings (⚙)** icon in the top-right corner of the panel.
4. Paste your **Gemini API key** (stored locally in `chrome.storage.local` — never uploaded to any third-party server).
5. Choose a **Gemini Flash** model (e.g. `gemini-3.5-flash-lite` or `gemini-3.8-flash`), click **Test**, then click **Save**.
6. Click **Back** and start chatting with the page!

---

## Development & Testing

```bash
pnpm test        # Run all unit & integration tests (Vitest)
pnpm typecheck   # Strict TypeScript check
pnpm build       # Rebuild .output/chrome-mv3/
```

After making code changes, run `pnpm build` and click the **Reload (↻)** icon on the **PageLens AI** card in `chrome://extensions` or `brave://extensions`.

## Architecture & Docs

- [ARCHITECTURE.md](./ARCHITECTURE.md) — Modular system design, permissions, and message protocol.
- [ROADMAP.md](./ROADMAP.md) — Phased implementation plan and verification criteria.
