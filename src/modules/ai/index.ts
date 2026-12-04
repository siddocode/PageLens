import { GeminiProvider } from './gemini';
import type { AIProvider, AIProviderId } from './types';

export * from './types';
export * from './models';
export { GeminiProvider, mapGeminiHttpError, parseGeminiSsePayload } from './gemini';

export function createAIProvider(providerId: AIProviderId = 'gemini'): AIProvider {
  switch (providerId) {
    case 'gemini':
      return new GeminiProvider();
    default:
      throw new Error(`Unsupported AI provider: ${String(providerId)}`);
  }
}

