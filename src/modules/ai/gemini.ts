import {
  AIError,
  type AIProvider,
  type ConnectionTestResult,
  type GenerateStreamRequest,
  type StreamChunk,
} from './types';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

interface GeminiErrorPayload {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    details?: Array<{
      '@type'?: string;
      reason?: string;
      retryDelay?: string;
      violations?: Array<{
        quotaMetric?: string;
        quotaId?: string;
        quotaValue?: string;
      }>;
    }>;
  };
}

interface GeminiStreamPayload {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
  promptFeedback?: {
    blockReason?: string;
  };
  usageMetadata?: {
    totalTokenCount?: number;
  };
}

export function mapGeminiHttpError(status: number, rawBody: string, model: string): AIError {
  let apiMessage = '';
  let apiStatus = '';
  let reason = '';
  let retryAfterSeconds: number | undefined;
  let quotaLimit: number | undefined;
  let quotaId = '';

  try {
    const parsed = JSON.parse(rawBody) as GeminiErrorPayload;
    apiMessage = parsed.error?.message ?? '';
    apiStatus = parsed.error?.status ?? '';
    const details = parsed.error?.details ?? [];
    reason = details[0]?.reason ?? '';

    for (const d of details) {
      if (d.retryDelay) {
        const match = /(\d+(?:\.\d+)?)s/.exec(d.retryDelay);
        if (match) retryAfterSeconds = Math.ceil(Number(match[1]));
      }
      if (d.violations?.length) {
        const v = d.violations[0]!;
        if (v.quotaId) quotaId = v.quotaId;
        if (v.quotaValue && /^\d+$/.test(v.quotaValue)) {
          quotaLimit = Number(v.quotaValue);
        }
      }
    }
  } catch {
    apiMessage = rawBody.slice(0, 200);
  }

  const combined = `${apiStatus} ${reason} ${quotaId} ${apiMessage}`.toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    combined.includes('api_key_invalid') ||
    combined.includes('api key not valid') ||
    combined.includes('permission_denied')
  ) {
    return new AIError(
      'Your Gemini API key appears invalid or lacks permission. Please verify it in Settings.',
      'INVALID_API_KEY',
      { status, retryable: false },
    );
  }

  if (status === 429 || combined.includes('resource_exhausted') || combined.includes('quota')) {
    const isPerMinute =
      combined.includes('perminute') ||
      combined.includes('per_minute') ||
      (retryAfterSeconds !== undefined && retryAfterSeconds <= 90 && !combined.includes('perday'));
    const isQuota =
      !isPerMinute &&
      (combined.includes('perday') ||
        combined.includes('per_day') ||
        combined.includes('daily') ||
        combined.includes('quota') ||
        combined.includes('billing'));

    const retryHint = retryAfterSeconds ? `~${retryAfterSeconds}s` : '~1 minute';
    return new AIError(
      isQuota
        ? `Daily quota limit reached for ${model}. Resets at midnight Pacific Time, or switch to another Flash model in Settings.`
        : `Rate limit reached for ${model}. Wait ${retryHint} and retry, or switch models in Settings.`,
      isQuota ? 'QUOTA_EXCEEDED' : 'RATE_LIMITED',
      { status, retryable: !isQuota, retryAfterSeconds, quotaLimit },
    );
  }

  if (status === 404 || combined.includes('not_found')) {
    return new AIError(
      `Model "${model}" was not found or is unavailable for your API key. Select a different Gemini Flash model in Settings.`,
      'MODEL_NOT_FOUND',
      { status, retryable: false },
    );
  }

  if (status >= 500) {
    return new AIError(
      'Google Gemini API is temporarily unavailable. Please try again in a moment.',
      'SERVER_ERROR',
      { status, retryable: true },
    );
  }

  return new AIError(
    apiMessage
      ? `Gemini API error (${status}): ${apiMessage}`
      : `Gemini API request failed with status ${status}.`,
    'UNKNOWN',
    { status, retryable: false },
  );
}

/**
 * Parses a single SSE JSON payload from Gemini's streamGenerateContent?alt=sse endpoint.
 */
export function parseGeminiSsePayload(dataLine: string): {
  text: string;
  finishReason?: string;
  blockedReason?: string;
  totalTokens?: number;
} {
  const parsed = JSON.parse(dataLine) as GeminiStreamPayload;

  if (parsed.promptFeedback?.blockReason) {
    return { text: '', blockedReason: parsed.promptFeedback.blockReason };
  }

  const candidate = parsed.candidates?.[0];
  const totalTokens = parsed.usageMetadata?.totalTokenCount;
  if (!candidate) return { text: '', totalTokens };

  const text = (candidate.content?.parts ?? [])
    .map((part) => part.text ?? '')
    .join('');

  return {
    text,
    finishReason: candidate.finishReason,
    totalTokens,
  };
}

export class GeminiProvider implements AIProvider {
  readonly id = 'gemini' as const;
  readonly displayName = 'Google Gemini';
  private readonly fetchImpl: typeof fetch;

  constructor(fetchImpl?: typeof fetch) {
    this.fetchImpl = fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  async *streamResponse(
    request: GenerateStreamRequest,
  ): AsyncGenerator<StreamChunk, void, unknown> {
    const apiKey = request.apiKey.trim();
    if (!apiKey) {
      throw new AIError(
        'No Gemini API key configured. Add your API key in Settings to start chatting.',
        'MISSING_API_KEY',
      );
    }

    const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(
      request.model,
    )}:streamGenerateContent?alt=sse`;

    const body = {
      system_instruction: {
        parts: [{ text: request.systemPrompt }],
      },
      contents: request.messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      generationConfig: {
        temperature: request.temperature ?? 0.2,
        maxOutputTokens: request.maxOutputTokens ?? 2048,
      },
    };

    let response: Response;
    try {
      response = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(body),
        signal: request.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new AIError('Response generation stopped.', 'ABORTED', { cause: err });
      }
      if (request.signal?.aborted) {
        throw new AIError('Response generation stopped.', 'ABORTED', { cause: err });
      }
      throw new AIError(
        'Network error while connecting to Google Gemini API. Check your internet connection.',
        'NETWORK_ERROR',
        { retryable: true, cause: err },
      );
    }

    if (!response.ok) {
      const rawError = await response.text().catch(() => '');
      throw mapGeminiHttpError(response.status, rawError, request.model);
    }

    if (!response.body) {
      throw new AIError('Gemini API returned an empty response stream.', 'UNKNOWN', {
        retryable: true,
      });
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let lastFinishReason: string | undefined;
    let lastTotalTokens: number | undefined;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;

          let parsed;
          try {
            parsed = parseGeminiSsePayload(payload);
          } catch {
            continue;
          }

          if (parsed.blockedReason) {
            throw new AIError(
              `Request was blocked by Gemini safety filters (${parsed.blockedReason}).`,
              'SAFETY_BLOCKED',
            );
          }

          if (parsed.finishReason) {
            lastFinishReason = parsed.finishReason;
          }
          if (parsed.totalTokens !== undefined) {
            lastTotalTokens = parsed.totalTokens;
          }

          if (parsed.text) {
            yield {
              text: parsed.text,
              done: false,
              finishReason: parsed.finishReason,
              totalTokens: parsed.totalTokens,
            };
          }
        }
      }

      // Flush remaining buffered line if complete
      const trailing = buffer.trim();
      if (trailing.startsWith('data:')) {
        const payload = trailing.slice(5).trim();
        if (payload && payload !== '[DONE]') {
          try {
            const parsed = parseGeminiSsePayload(payload);
            if (parsed.totalTokens !== undefined) lastTotalTokens = parsed.totalTokens;
            if (parsed.text) {
              yield {
                text: parsed.text,
                done: false,
                finishReason: parsed.finishReason,
                totalTokens: parsed.totalTokens,
              };
            }
          } catch {
            // Ignore incomplete trailing JSON
          }
        }
      }

      if (lastFinishReason === 'SAFETY' || lastFinishReason === 'PROHIBITED_CONTENT') {
        throw new AIError(
          'Response was stopped by Gemini safety filters.',
          'SAFETY_BLOCKED',
        );
      }

      yield { text: '', done: true, finishReason: lastFinishReason, totalTokens: lastTotalTokens };
    } catch (err) {
      if (err instanceof AIError) throw err;
      if (
        (err instanceof DOMException && err.name === 'AbortError') ||
        request.signal?.aborted
      ) {
        throw new AIError('Response generation stopped.', 'ABORTED', { cause: err });
      }
      throw new AIError(
        'Connection interrupted while streaming response from Gemini.',
        'NETWORK_ERROR',
        { retryable: true, cause: err },
      );
    } finally {
      reader.releaseLock();
    }
  }

  async testConnection(apiKey: string, model: string): Promise<ConnectionTestResult> {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      return {
        ok: false,
        code: 'MISSING_API_KEY',
        message: 'Please enter a Gemini API key first.',
      };
    }

    const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`;

    try {
      const response = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': trimmed,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Hi' }] }],
          generationConfig: { maxOutputTokens: 1 },
        }),
      });

      if (!response.ok) {
        const raw = await response.text().catch(() => '');
        const mapped = mapGeminiHttpError(response.status, raw, model);
        return { ok: false, code: mapped.code, message: mapped.message };
      }

      return {
        ok: true,
        message: `Connected to ${model}.`,
      };
    } catch {
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        message: 'Could not reach Google Gemini API. Check your internet connection.',
      };
    }
  }
}

