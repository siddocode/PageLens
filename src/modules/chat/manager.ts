import { AIError, createAIProvider, type AIProvider } from '../ai';
import type { DocumentChunk } from '../chunking/types';
import { sanitizeAndExtractCitations } from '../citations/parser';
import type { ExtractedPage } from '../extraction/types';
import { buildPromptMessages } from '../prompts/builder';
import { SYSTEM_PROMPT } from '../prompts/system';
import { selectContextForQuery } from '../retrieval';
import type { ChatMessage } from './types';

export interface AskPageParams {
  page: ExtractedPage;
  chunks: DocumentChunk[];
  history: ChatMessage[];
  query: string;
  apiKey: string;
  model: string;
  forceGlobalCoverage?: boolean;
  provider?: AIProvider;
  signal?: AbortSignal;
  onUpdate: (partial: {
    content: string;
    citations: ChatMessage['citations'];
    contextMode: ChatMessage['contextMode'];
    contextChunksUsed: number;
  }) => void;
}

export interface AskPageResult {
  content: string;
  citations: NonNullable<ChatMessage['citations']>;
  contextMode: NonNullable<ChatMessage['contextMode']>;
  contextChunksUsed: number;
  totalTokens?: number;
}

export async function streamPageAnswer(params: AskPageParams): Promise<AskPageResult> {
  const provider = params.provider ?? createAIProvider('gemini');

  const selected = selectContextForQuery(params.chunks, params.query, {
    forceGlobalCoverage: params.forceGlobalCoverage,
  });

  const cleanHistory = params.history
    .filter((m) => !m.error && m.content.trim().length > 0)
    .map((m) => ({ role: m.role, content: m.content }));

  const messages = buildPromptMessages({
    page: params.page,
    selectedChunks: selected.chunks,
    selectionMode: selected.mode,
    totalPageChunks: selected.totalPageChunks,
    history: cleanHistory,
    userQuery: params.query,
  });

  let rawText = '';
  let totalTokens: number | undefined;

  try {
    for await (const chunk of provider.streamResponse({
      apiKey: params.apiKey,
      model: params.model,
      systemPrompt: SYSTEM_PROMPT,
      messages,
      signal: params.signal,
    })) {
      if (chunk.totalTokens !== undefined) {
        totalTokens = chunk.totalTokens;
      }
      if (chunk.text) {
        rawText += chunk.text;
        const { cleanedText, citations } = sanitizeAndExtractCitations(rawText, selected.chunks);
        params.onUpdate({
          content: cleanedText,
          citations,
          contextMode: selected.mode,
          contextChunksUsed: selected.chunks.length,
        });
      }
    }
  } catch (err) {
    if (err instanceof AIError && err.code === 'ABORTED' && rawText.trim().length > 0) {
      const { cleanedText, citations } = sanitizeAndExtractCitations(rawText, selected.chunks);
      return {
        content: cleanedText,
        citations,
        contextMode: selected.mode,
        contextChunksUsed: selected.chunks.length,
        totalTokens,
      };
    }
    throw err;
  }

  const finalParsed = sanitizeAndExtractCitations(rawText.trim(), selected.chunks);
  return {
    content: finalParsed.cleanedText,
    citations: finalParsed.citations,
    contextMode: selected.mode,
    contextChunksUsed: selected.chunks.length,
    totalTokens,
  };
}

