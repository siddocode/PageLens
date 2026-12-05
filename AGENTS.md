# AGENTS.md — PageLens AI

> **Token-Saving Rule for AI Agents:** Do **not** blindly scan or read all files in `src/`.
> Read [`agent-context/CODEBASE_MAP.md`](./agent-context/CODEBASE_MAP.md) first (~2k tokens) for the complete architecture, data flows, invariants, and exact file-to-task routing.
> Check [`agent-context/SYMBOLS.md`](./agent-context/SYMBOLS.md) for the auto-generated list of every file and exported symbol in `src/`.

## Quick Commands
- `pnpm test` — Run all Vitest suites (`jsdom`, 5 files / 28 tests)
- `pnpm typecheck` — Strict TypeScript check (`tsc --noEmit`)
- `pnpm build` — Build Chrome MV3 extension into `.output/chrome-mv3/`
- `pnpm context:update` — Regenerate `agent-context/SYMBOLS.md` after adding/renaming exports

## Hard Invariants (Never Violate)
1. **Zero-backend, BYOK only:** Never add a backend proxy or telemetry. Pass the Gemini API key strictly in the `x-goog-api-key` header (never query params, never `console.log`).
2. **Untrusted webpage boundary:** All extracted page text must stay inside `<untrusted_webpage_content>` tags and be sanitized via `sanitizeUntrustedText()`.
3. **No fabricated citations:** Every `[S#]` shown in UI must pass `sanitizeAndExtractCitations()` against the exact chunks supplied in that turn.
4. **Minimal MV3 permissions:** Keep `sidePanel`, `activeTab`, `scripting`, `storage`, and `https://generativelanguage.googleapis.com/*`. Broad `<all_urls>` stays strictly in `optional_host_permissions`.
5. **Strict TypeScript:** `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitReturns: true`, `noFallthroughCasesInSwitch: true`.

