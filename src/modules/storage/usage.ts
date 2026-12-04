const USAGE_STORAGE_KEY = 'pagelens_daily_usage_v2';

/**
 * Default free-tier daily request estimates per model family.
 * Auto-calibrates automatically if Google's 429 response returns an exact quotaValue.
 */
export function getDefaultDailyLimit(modelId: string): number {
  if (/lite/i.test(modelId)) return 50;
  return 20;
}

export interface ModelDailyUsage {
  /** Quota day key in America/Los_Angeles (Google Gemini daily quotas reset at midnight PT) */
  date: string;
  requests: number;
  tokens: number;
  estimatedLimit: number;
  exhausted?: boolean;
  /** Epoch ms until which a per-minute rate limit is active */
  rateLimitedUntil?: number;
}

type UsageMap = Record<string, ModelDailyUsage>;

/**
 * Returns the current YYYY-MM-DD in Pacific Time (America/Los_Angeles),
 * matching Google Gemini Developer API's official daily quota reset schedule.
 */
export function getPacificDateKey(now = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value ?? String(now.getUTCFullYear());
    const m = parts.find((p) => p.type === 'month')?.value ?? String(now.getUTCMonth() + 1).padStart(2, '0');
    const d = parts.find((p) => p.type === 'day')?.value ?? String(now.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/**
 * Returns a human-readable countdown until the next midnight Pacific Time (e.g. "9h 42m").
 */
export function formatTimeUntilDailyReset(now = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(now);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const minutesLeft = Math.max(1, 24 * 60 - (hour * 60 + minute));
    const h = Math.floor(minutesLeft / 60);
    const m = minutesLeft % 60;
    if (h === 0) return `${m}m`;
    return `${h}h ${m}m`;
  } catch {
    return 'midnight PT';
  }
}

function hasChromeStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

async function readAllUsage(): Promise<UsageMap> {
  try {
    if (!hasChromeStorage()) {
      const raw = localStorage.getItem(USAGE_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as UsageMap) : {};
    }
    const res = await chrome.storage.local.get(USAGE_STORAGE_KEY);
    return (res[USAGE_STORAGE_KEY] as UsageMap | undefined) ?? {};
  } catch {
    return {};
  }
}

async function writeAllUsage(map: UsageMap): Promise<void> {
  try {
    if (!hasChromeStorage()) {
      localStorage.setItem(USAGE_STORAGE_KEY, JSON.stringify(map));
      return;
    }
    await chrome.storage.local.set({ [USAGE_STORAGE_KEY]: map });
  } catch {
    // Non-fatal
  }
}

export async function getModelDailyUsage(modelId: string): Promise<ModelDailyUsage> {
  const today = getPacificDateKey();
  const map = await readAllUsage();
  const existing = map[modelId];
  const defaultLimit = getDefaultDailyLimit(modelId);

  if (!existing || existing.date !== today) {
    return {
      date: today,
      requests: 0,
      tokens: 0,
      estimatedLimit: existing?.estimatedLimit || defaultLimit,
      exhausted: false,
    };
  }

  return existing;
}

export async function recordModelRequest(
  modelId: string,
  tokensUsed = 0,
): Promise<ModelDailyUsage> {
  const today = getPacificDateKey();
  const map = await readAllUsage();
  const current = await getModelDailyUsage(modelId);

  const nextRequests = current.requests + 1;
  // If user exceeds our conservative estimate and Google still allows it, smoothly expand the cap
  const nextLimit =
    nextRequests > current.estimatedLimit ? Math.ceil(nextRequests / 10) * 10 + 10 : current.estimatedLimit;

  const updated: ModelDailyUsage = {
    date: today,
    requests: nextRequests,
    tokens: current.tokens + Math.max(0, tokensUsed),
    estimatedLimit: nextLimit,
    exhausted: false,
    rateLimitedUntil: undefined,
  };

  map[modelId] = updated;
  await writeAllUsage(map);
  return updated;
}

export async function markModelQuotaExhausted(
  modelId: string,
  reportedLimit?: number,
): Promise<ModelDailyUsage> {
  const today = getPacificDateKey();
  const map = await readAllUsage();
  const current = await getModelDailyUsage(modelId);

  const calibratedLimit =
    reportedLimit && reportedLimit > 0
      ? reportedLimit
      : Math.max(current.requests, current.estimatedLimit);

  const updated: ModelDailyUsage = {
    ...current,
    date: today,
    requests: Math.max(current.requests, calibratedLimit),
    estimatedLimit: calibratedLimit,
    exhausted: true,
  };

  map[modelId] = updated;
  await writeAllUsage(map);
  return updated;
}

export async function markModelRateLimited(
  modelId: string,
  retryAfterSeconds = 60,
): Promise<ModelDailyUsage> {
  const today = getPacificDateKey();
  const map = await readAllUsage();
  const current = await getModelDailyUsage(modelId);

  const updated: ModelDailyUsage = {
    ...current,
    date: today,
    rateLimitedUntil: Date.now() + Math.max(10, retryAfterSeconds) * 1000,
  };

  map[modelId] = updated;
  await writeAllUsage(map);
  return updated;
}

export async function clearAllUsage(): Promise<void> {
  try {
    if (!hasChromeStorage()) {
      localStorage.removeItem(USAGE_STORAGE_KEY);
      return;
    }
    await chrome.storage.local.remove(USAGE_STORAGE_KEY);
  } catch {
    // Non-fatal
  }
}

export function getUsagePercent(usage: ModelDailyUsage): number {
  if (usage.exhausted) return 100;
  if (usage.estimatedLimit <= 0) return 0;
  return Math.min(100, Math.round((usage.requests / usage.estimatedLimit) * 100));
}
