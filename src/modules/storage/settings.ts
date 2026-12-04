import { DEFAULT_GEMINI_MODEL } from '../ai/models';
import type { UserSettings } from './types';

const SETTINGS_STORAGE_KEY = 'pagelens_settings_v1';

export const DEFAULT_SETTINGS: UserSettings = {
  apiKey: '',
  model: DEFAULT_GEMINI_MODEL,
  theme: 'system',
  privacyAccepted: false,
  autoExtractOnTabChange: false,
};

function hasChromeStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

export async function loadSettings(): Promise<UserSettings> {
  if (!hasChromeStorage()) {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<UserSettings>) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  const result = await chrome.storage.local.get(SETTINGS_STORAGE_KEY);
  const stored = result[SETTINGS_STORAGE_KEY] as Partial<UserSettings> | undefined;
  return {
    ...DEFAULT_SETTINGS,
    ...(stored ?? {}),
  };
}

export async function saveSettings(patch: Partial<UserSettings>): Promise<UserSettings> {
  const current = await loadSettings();
  const next: UserSettings = {
    ...current,
    ...patch,
    apiKey: (patch.apiKey ?? current.apiKey).trim(),
  };

  if (!hasChromeStorage()) {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    return next;
  }

  await chrome.storage.local.set({ [SETTINGS_STORAGE_KEY]: next });
  return next;
}

export async function clearSettings(): Promise<void> {
  if (!hasChromeStorage()) {
    localStorage.removeItem(SETTINGS_STORAGE_KEY);
    return;
  }
  await chrome.storage.local.remove(SETTINGS_STORAGE_KEY);
}

