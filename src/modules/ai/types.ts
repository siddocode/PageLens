export type AIProviderId = 'gemini';

export type AIErrorCode =
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'RATE_LIMITED'
  | 'QUOTA_EXCEEDED'
  | 'MODEL_NOT_FOUND'
  | 'SAFETY_BLOCKED'
  | 'SERVER_ERROR'
  | 'NETWORK_ERROR'
  | 'ABORTED'
  | 'UNKNOWN';

export class AIError extends Error {
  readonly code: AIErrorCode;
  readonly status?: number;
  readonly retryable: boolean;
  readonly retryAfterSeconds?: number;
  readonly quotaLimit?: number;

  constructor(
    message: string,
    code: AIErrorCode,
    options?: {
      status?: number;
      retryable?: boolean;
      retryAfterSeconds?: number;
      quotaLimit?: number;
      cause?: unknown;
    },
  ) {
    super(message);
    this.name = 'AIError';
    this.code = code;
    this.status = options?.status;
    this.retryable = options?.retryable ?? false;
    this.retryAfterSeconds = options?.retryAfterSeconds;
    this.quotaLimit = options?.quotaLimit;
    if (options?.cause !== undefined) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}

export interface ModelOption {
  id: string;
  label: string;
  description: string;
  provider: AIProviderId;
  contextWindowTokens: number;
}

export interface AIMessageTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface GenerateStreamRequest {
  apiKey: string;
  model: string;
  systemPrompt: string;
  messages: AIMessageTurn[];
  temperature?: number;
  maxOutputTokens?: number;
  signal?: AbortSignal;
}

export interface StreamChunk {
  text: string;
  done: boolean;
  finishReason?: string;
  totalTokens?: number;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
  code?: AIErrorCode;
}

export interface AIProvider {
  readonly id: AIProviderId;
  readonly displayName: string;
  streamResponse(request: GenerateStreamRequest): AsyncGenerator<StreamChunk, void, unknown>;
  testConnection(apiKey: string, model: string): Promise<ConnectionTestResult>;
}

