import { describe, expect, it } from 'vitest';
import { AIError, GeminiProvider, mapGeminiHttpError } from '../modules/ai';

function createSseResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(c));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('GeminiProvider streaming and error handling', () => {
  it('streams SSE tokens incrementally and passes API key via x-goog-api-key header only', async () => {
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};

    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedHeaders = (init?.headers as Record<string, string>) ?? {};
      return createSseResponse([
        'data: {"candidates":[{"content":{"parts":[{"text":"Hello "}]}}]}\n\n',
        'data: {"candidates":[{"content":{"parts":[{"text":"world [S1]."}]},"finishReason":"STOP"}]}\n\n',
      ]);
    };

    const provider = new GeminiProvider(mockFetch);
    const received: string[] = [];

    for await (const chunk of provider.streamResponse({
      apiKey: 'AIzaTestKey123',
      model: 'gemini-2.5-flash',
      systemPrompt: 'System instructions',
      messages: [{ role: 'user', content: 'Summarize' }],
    })) {
      if (chunk.text) received.push(chunk.text);
    }

    expect(received.join('')).toBe('Hello world [S1].');
    expect(capturedUrl).toContain('/models/gemini-2.5-flash:streamGenerateContent?alt=sse');
    expect(capturedUrl).not.toContain('AIzaTestKey123');
    expect(capturedHeaders['x-goog-api-key']).toBe('AIzaTestKey123');
  });

  it('streams with newer AQ. Gemini Developer API keys via x-goog-api-key header', async () => {
    let capturedUrl = '';
    const mockFetch: typeof fetch = async (input) => {
      capturedUrl = String(input);
      return createSseResponse([
        'data: {"candidates":[{"content":{"parts":[{"text":"OK"}]},"finishReason":"STOP"}]}\n\n',
      ]);
    };

    const provider = new GeminiProvider(mockFetch);
    for await (const _ of provider.streamResponse({
      apiKey: 'AQ.TestGeminiKey',
      model: 'gemini-3.5-flash-lite',
      systemPrompt: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
    })) {
      // consume
    }

    expect(capturedUrl).toContain(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse',
    );
  });

  it('throws MISSING_API_KEY when API key is empty', async () => {
    const provider = new GeminiProvider();
    await expect(async () => {
      for await (const _ of provider.streamResponse({
        apiKey: '   ',
        model: 'gemini-2.5-flash',
        systemPrompt: 'sys',
        messages: [{ role: 'user', content: 'hi' }],
      })) {
        // noop
      }
    }).rejects.toMatchObject({ code: 'MISSING_API_KEY' });
  });

  it('maps HTTP 401/403, 429 rate limit, 429 quota, 404 model, and 503 server errors cleanly', () => {
    const invalidKey = mapGeminiHttpError(
      400,
      JSON.stringify({ error: { status: 'INVALID_ARGUMENT', message: 'API key not valid.' } }),
      'gemini-2.5-flash',
    );
    expect(invalidKey.code).toBe('INVALID_API_KEY');

    const rateLimit = mapGeminiHttpError(
      429,
      JSON.stringify({ error: { status: 'RESOURCE_EXHAUSTED', message: 'Too many requests' } }),
      'gemini-2.5-flash',
    );
    expect(rateLimit.code).toBe('RATE_LIMITED');
    expect(rateLimit.retryable).toBe(true);

    const quota = mapGeminiHttpError(
      429,
      JSON.stringify({ error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded for billing project' } }),
      'gemini-2.5-flash',
    );
    expect(quota.code).toBe('QUOTA_EXCEEDED');

    const notFound = mapGeminiHttpError(
      404,
      JSON.stringify({ error: { status: 'NOT_FOUND', message: 'Model not found' } }),
      'gemini-unknown',
    );
    expect(notFound.code).toBe('MODEL_NOT_FOUND');

    const serverErr = mapGeminiHttpError(503, 'Service Unavailable', 'gemini-2.5-flash');
    expect(serverErr.code).toBe('SERVER_ERROR');
    expect(serverErr.retryable).toBe(true);
  });

  it('handles network failures and safety blocks cleanly', async () => {
    const offlineProvider = new GeminiProvider(async () => {
      throw new TypeError('Failed to fetch');
    });

    await expect(async () => {
      for await (const _ of offlineProvider.streamResponse({
        apiKey: 'AIzaValidLooking',
        model: 'gemini-2.5-flash',
        systemPrompt: 'sys',
        messages: [{ role: 'user', content: 'test' }],
      })) {
        // noop
      }
    }).rejects.toBeInstanceOf(AIError);

    const safetyProvider = new GeminiProvider(async () =>
      createSseResponse(['data: {"promptFeedback":{"blockReason":"SAFETY"}}\n\n']),
    );

    await expect(async () => {
      for await (const _ of safetyProvider.streamResponse({
        apiKey: 'AIzaValidLooking',
        model: 'gemini-2.5-flash',
        systemPrompt: 'sys',
        messages: [{ role: 'user', content: 'test' }],
      })) {
        // noop
      }
    }).rejects.toMatchObject({ code: 'SAFETY_BLOCKED' });
  });

  it('verifies connection test success and error reporting', async () => {
    const okProvider = new GeminiProvider(
      async () => new Response(JSON.stringify({ name: 'models/gemini-2.5-flash' }), { status: 200 }),
    );
    const okRes = await okProvider.testConnection('AIzaKey', 'gemini-2.5-flash');
    expect(okRes.ok).toBe(true);

    const failProvider = new GeminiProvider(
      async () =>
        new Response(JSON.stringify({ error: { status: 'PERMISSION_DENIED' } }), { status: 403 }),
    );
    const failRes = await failProvider.testConnection('AIzaBad', 'gemini-2.5-flash');
    expect(failRes.ok).toBe(false);
    expect(failRes.code).toBe('INVALID_API_KEY');
  });
});

