import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { createAIProvider, GEMINI_MODELS } from '../modules/ai';
import type { ThemePreference, UserSettings } from '../modules/storage/types';

interface SettingsViewProps {
  settings: UserSettings;
  onSave: (patch: Partial<UserSettings>) => Promise<void>;
  onClearAllData: () => Promise<void>;
  onClose: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onSave,
  onClearAllData,
  onClose,
}) => {
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const isPresetModel = GEMINI_MODELS.some((m) => m.id === settings.model);
  const [modelSelect, setModelSelect] = useState(isPresetModel ? settings.model : '__custom__');
  const [customModel, setCustomModel] = useState(isPresetModel ? '' : settings.model);
  const model = modelSelect === '__custom__' ? customModel.trim() : modelSelect;
  const [theme, setTheme] = useState<ThemePreference>(settings.theme);

  useEffect(() => {
    setTheme(settings.theme);
  }, [settings.theme]);
  const [autoExtract, setAutoExtract] = useState(settings.autoExtractOnTabChange);
  const [showKey, setShowKey] = useState(false);
  const [showPrivacyInfo, setShowPrivacyInfo] = useState(false);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    setSavedFeedback(false);
    await onSave({
      apiKey: apiKey.trim(),
      model,
      theme,
      privacyAccepted: Boolean(apiKey.trim()),
      autoExtractOnTabChange: autoExtract,
    });
    setSaving(false);
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 1800);
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    const provider = createAIProvider('gemini');
    const result = await provider.testConnection(apiKey, model);
    setTestResult({ ok: result.ok, message: result.message });
    setTesting(false);
  };

  const handleToggleAutoExtract = async (checked: boolean) => {
    if (checked && typeof chrome !== 'undefined' && chrome.permissions?.request) {
      try {
        const granted = await chrome.permissions.request({
          origins: ['https://*/*', 'http://*/*'],
        });
        setAutoExtract(granted);
        await onSave({ autoExtractOnTabChange: granted });
        return;
      } catch {
        setAutoExtract(false);
        return;
      }
    }
    setAutoExtract(checked);
    await onSave({ autoExtractOnTabChange: checked });
  };

  const handleClearAll = async () => {
    setClearing(true);
    await onClearAllData();
    setApiKey('');
    setAutoExtract(false);
    setConfirmClear(false);
    setTestResult(null);
    setClearing(false);
  };

  return (
    <div className="flex flex-1 flex-col overflow-x-hidden overflow-y-auto px-4 py-3">
      {/* Top Bar */}
      <div className="mb-4 flex items-center justify-between">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">Settings</span>
      </div>

      {/* API Key & Model — Clean Flat Form */}
      <div className="space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="gemini-api-key"
              className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Gemini API Key
            </label>
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 text-[11px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              Get key
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>

          <div className="relative">
            <input
              id="gemini-api-key"
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Paste your API key"
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 py-2 pr-9 pl-3 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-500 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-[#161618] dark:text-zinc-100 dark:focus:border-zinc-500"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              title={showKey ? 'Hide key' : 'Show key'}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            >
              {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="gemini-model"
            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            Model
          </label>
          <select
            id="gemini-model"
            value={modelSelect}
            onChange={(e) => setModelSelect(e.target.value)}
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-500 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-[#161618] dark:text-zinc-100 dark:focus:border-zinc-500"
          >
            {GEMINI_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} ({m.id})
              </option>
            ))}
            <option value="__custom__">Custom model ID…</option>
          </select>
          {modelSelect === '__custom__' && (
            <input
              type="text"
              value={customModel}
              onChange={(e) => setCustomModel(e.target.value)}
              placeholder="e.g. gemini-3.8-flash"
              spellCheck={false}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-500 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-[#161618] dark:text-zinc-100"
            />
          )}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !model}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-700 disabled:opacity-45 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            {savedFeedback ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Saved
              </>
            ) : saving ? (
              'Saving…'
            ) : (
              'Save'
            )}
          </button>

          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing || !apiKey.trim() || !model}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-45 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800/80"
          >
            {testing && <Loader2 className="h-3 w-3 animate-spin" />}
            Test
          </button>
        </div>

        {testResult && (
          <div
            className={`flex items-start gap-1.5 rounded-lg px-2.5 py-2 text-[11px] ${
              testResult.ok
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                : 'bg-rose-500/10 text-rose-700 dark:text-rose-400'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span>{testResult.message}</span>
          </div>
        )}
      </div>

      {/* Subtle Divider */}
      <hr className="my-5 border-zinc-200 dark:border-zinc-800/90" />

      {/* Minimal Preferences Rows */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-zinc-700 dark:text-zinc-300">Theme</span>
          <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-[#161618]">
            {(
              [
                { id: 'system', label: 'Auto' },
                { id: 'light', label: 'Light' },
                { id: 'dark', label: 'Dark' },
              ] as const
            ).map(({ id, label }) => (
              <button
                key={id}
                type="button"
                title={id === 'system' ? 'Automatically matches the current webpage theme' : undefined}
                onClick={() => {
                  setTheme(id);
                  onSave({ theme: id });
                }}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  theme === id
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-2">
          <span className="text-xs text-zinc-700 dark:text-zinc-300">Auto-read on tab switch</span>
          <input
            type="checkbox"
            checked={autoExtract}
            onChange={(e) => handleToggleAutoExtract(e.target.checked)}
            className="h-4 w-4 rounded border-zinc-300 accent-zinc-900 dark:border-zinc-700 dark:accent-zinc-100"
          />
        </label>

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-zinc-700 dark:text-zinc-300">Local data</span>
          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
            >
              Clear all
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={clearing}
                onClick={handleClearAll}
                className="rounded-md bg-rose-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {clearing ? 'Clearing…' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Quiet Footer Privacy Disclosure */}
      <div className="mt-auto pt-6">
        <div className="flex items-center justify-between text-[10px] text-zinc-400 dark:text-zinc-500">
          <span>Keys stay local · Direct to Google Gemini</span>
          <button
            type="button"
            onClick={() => setShowPrivacyInfo((v) => !v)}
            className="underline-offset-2 hover:text-zinc-700 hover:underline dark:hover:text-zinc-300"
          >
            {showPrivacyInfo ? 'Hide' : 'Privacy'}
          </button>
        </div>

        {showPrivacyInfo && (
          <p className="mt-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 text-[10px] leading-relaxed text-zinc-600 dark:border-zinc-800 dark:bg-[#161618] dark:text-zinc-400">
            No backend server. Page excerpts and questions are sent directly to Google&apos;s Gemini
            API using your key. On Google&apos;s free tier, Google may use API data to improve
            products.{' '}
            <a
              href="https://ai.google.dev/gemini-api/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              Gemini Terms
            </a>
          </p>
        )}
      </div>
    </div>
  );
};
