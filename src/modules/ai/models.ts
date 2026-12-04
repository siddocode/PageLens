import type { ModelOption } from './types';

export const GEMINI_MODELS: readonly ModelOption[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    description: 'Fast, reliable default Flash model for webpage Q&A.',
    provider: 'gemini',
    contextWindowTokens: 1_000_000,
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    description: 'Latest high-capability Gemini Flash model.',
    provider: 'gemini',
    contextWindowTokens: 1_000_000,
  },
  {
    id: 'gemini-3.7-flash',
    label: 'Gemini 3.7 Flash',
    description: 'Balanced speed and reasoning.',
    provider: 'gemini',
    contextWindowTokens: 1_000_000,
  },
  {
    id: 'gemini-3.5-flash',
    label: 'Gemini 3.5 Flash',
    description: 'Strong general-purpose Flash model.',
    provider: 'gemini',
    contextWindowTokens: 1_000_000,
  },
  {
    id: 'gemini-flash-latest',
    label: 'Gemini Flash Latest',
    description: 'Automatically tracks Google’s latest Flash release.',
    provider: 'gemini',
    contextWindowTokens: 1_000_000,
  },
] as const;

export const DEFAULT_GEMINI_MODEL = GEMINI_MODELS[0]!.id;

export function getModelOption(modelId: string): ModelOption | undefined {
  return GEMINI_MODELS.find((m) => m.id === modelId);
}
