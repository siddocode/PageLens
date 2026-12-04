import type { AIMessageTurn } from '../ai/types';
import type { DocumentChunk } from '../chunking/types';
import type { ExtractedPage } from '../extraction/types';
import type { ContextSelectionMode } from '../retrieval/types';

export interface BuildPromptInput {
  page: ExtractedPage;
  selectedChunks: DocumentChunk[];
  selectionMode: ContextSelectionMode;
  totalPageChunks: number;
  history: AIMessageTurn[];
  userQuery: string;
}

/**
 * Escapes closing tags inside untrusted webpage text so webpage content
 * cannot break out of the <untrusted_webpage_content> delimiter.
 */
function sanitizeUntrustedText(text: string): string {
  return text.replace(/<\/?untrusted_webpage_content>/gi, '[redacted-tag]');
}

export function formatContextBlock(
  page: ExtractedPage,
  chunks: DocumentChunk[],
  mode: ContextSelectionMode,
  totalPageChunks: number,
): string {
  const metaLines = [
    `Title: ${sanitizeUntrustedText(page.title)}`,
    `URL: ${page.url}`,
    `Domain: ${page.domain}`,
    `Word Count: ${page.wordCount}`,
    mode === 'full'
      ? `Context Coverage: Complete webpage (${chunks.length} sections)`
      : `Context Coverage: ${chunks.length} most relevant sections retrieved out of ${totalPageChunks} total sections`,
  ];

  const chunkBlocks = chunks.map(
    (c) =>
      `[${c.sourceId}] Heading: ${sanitizeUntrustedText(c.heading)}\n${sanitizeUntrustedText(c.text)}`,
  );

  return [
    '<untrusted_webpage_content>',
    ...metaLines,
    '',
    ...chunkBlocks,
    '</untrusted_webpage_content>',
  ].join('\n');
}

/**
 * Builds conversation turns for the AI provider, placing the untrusted webpage
 * context in the latest user turn while keeping recent chat history concise.
 */
export function buildPromptMessages(input: BuildPromptInput): AIMessageTurn[] {
  const MAX_HISTORY_TURNS = 6;
  const MAX_OLDER_ASSISTANT_CHARS = 600;
  const recentHistory = input.history.slice(-MAX_HISTORY_TURNS).map((turn, idx, arr) => {
    const isOlderAssistant = turn.role === 'assistant' && idx < arr.length - 1;
    if (isOlderAssistant && turn.content.length > MAX_OLDER_ASSISTANT_CHARS) {
      return {
        ...turn,
        content: `${turn.content.slice(0, MAX_OLDER_ASSISTANT_CHARS)}…`,
      };
    }
    return turn;
  });

  const contextBlock = formatContextBlock(
    input.page,
    input.selectedChunks,
    input.selectionMode,
    input.totalPageChunks,
  );

  const finalUserMessage = `${contextBlock}\n\nUser question: ${input.userQuery}`;

  return [
    ...recentHistory,
    {
      role: 'user',
      content: finalUserMessage,
    },
  ];
}

