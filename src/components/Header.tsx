import React, { useEffect, useState } from 'react';
import { Globe, Settings, Plus, RefreshCw, Loader2, Monitor, Sun, Moon } from 'lucide-react';
import type { ExtractionStatus } from '../modules/extraction/types';
import type { ActiveTabInfo } from '../modules/messaging/protocol';
import type { ThemePreference } from '../modules/storage/types';
import {
  formatTimeUntilDailyReset,
  getUsagePercent,
  type ModelDailyUsage,
} from '../modules/storage/usage';

interface HeaderProps {
  tabInfo: ActiveTabInfo | null;
  extraction: ExtractionStatus;
  chunkCount: number;
  hasMessages: boolean;
  tabChangedNotice: boolean;
  isSettingsOpen: boolean;
  theme: ThemePreference;
  dailyUsage?: ModelDailyUsage | null;
  onThemeChange: (theme: ThemePreference) => void;
  onToggleSettings: () => void;
  onNewChat: () => void;
  onRefresh: () => void;
}

const themeModes = {
  system: { label: 'Auto', icon: Monitor, next: 'light' },
  light: { label: 'Light', icon: Sun, next: 'dark' },
  dark: { label: 'Dark', icon: Moon, next: 'system' },
} as const;

export const Header: React.FC<HeaderProps> = ({
  tabInfo,
  extraction,
  chunkCount,
  hasMessages,
  tabChangedNotice,
  isSettingsOpen,
  theme,
  dailyUsage,
  onThemeChange,
  onToggleSettings,
  onNewChat,
  onRefresh,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!dailyUsage?.rateLimitedUntil || dailyUsage.rateLimitedUntil <= Date.now()) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [dailyUsage?.rateLimitedUntil]);

  const isExtracting = extraction.state === 'extracting';
  const { label: themeLabel, icon: ThemeIcon, next: nextTheme } = themeModes[theme];
  const themeButtonLabel = `${themeLabel} theme. Switch to ${themeModes[nextTheme].label}`;

  const pageTitle =
    extraction.state === 'ready'
      ? extraction.page.title
      : tabInfo?.title || 'Current Webpage';

  const favIconUrl =
    extraction.state === 'ready'
      ? extraction.page.favIconUrl || tabInfo?.favIconUrl
      : tabInfo?.favIconUrl;

  const domain =
    extraction.state === 'ready'
      ? extraction.page.domain
      : (() => {
          try {
            return tabInfo?.url ? new URL(tabInfo.url).hostname.replace(/^www\./, '') : '';
          } catch {
            return '';
          }
        })();

  const metaLine =
    extraction.state === 'ready'
      ? `${domain ? `${domain} · ` : ''}${extraction.page.wordCount.toLocaleString()} words · ${chunkCount} ${chunkCount === 1 ? 'section' : 'sections'}`
      : isExtracting
        ? 'Reading page…'
        : domain || 'No page loaded';

  return (
    <header className="shrink-0 border-b border-zinc-200 bg-white px-3 py-2.5 dark:border-zinc-800/90 dark:bg-[#0D0D0F]">
      <div className="flex items-center justify-between gap-2">
        {/* Brand */}
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-3.5 w-3.5"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="6" />
              <path d="m19.5 19.5-3.8-3.8" />
            </svg>
          </div>
          <span className="text-[13px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            PageLens
          </span>
          {!isSettingsOpen && extraction.state === 'ready' && (
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" title="Page ready" />
          )}
          {!isSettingsOpen && isExtracting && (
            <Loader2 className="h-3 w-3 shrink-0 animate-spin text-zinc-400" />
          )}
        </div>

        {/* Top Actions: New Chat + Settings */}
        <div className="flex shrink-0 items-center gap-1">
          {!isSettingsOpen && (
            <button
              type="button"
              onClick={onNewChat}
              disabled={!hasMessages}
              title="Start a new chat for this page"
              className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-35 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <Plus className="h-3 w-3" />
              New
            </button>
          )}
          <button
            type="button"
            onClick={() => onThemeChange(nextTheme)}
            title={themeButtonLabel}
            aria-label={themeButtonLabel}
            className="rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100"
          >
            <ThemeIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onToggleSettings}
            title={isSettingsOpen ? 'Close settings' : 'Settings'}
            className={`rounded-md p-1.5 transition-colors ${
              isSettingsOpen
                ? 'bg-zinc-200/80 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100'
            }`}
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Single Compact Active Page Row (includes word count & Refresh) */}
      {!isSettingsOpen && (
        <div className="mt-2 flex items-center gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50 px-2.5 py-1.5 dark:border-zinc-800/80 dark:bg-[#161618]">
          {favIconUrl ? (
            <img
              src={favIconUrl}
              alt=""
              className="h-3.5 w-3.5 shrink-0 rounded-xs"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          ) : (
            <Globe className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          )}

          <div className="min-w-0 flex-1">
            <p
              className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100"
              title={pageTitle}
            >
              {pageTitle}
            </p>
            <p className="truncate text-[10px] text-zinc-500 dark:text-zinc-400">{metaLine}</p>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isExtracting}
            title={tabChangedNotice ? 'Load new page' : 'Re-read page'}
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors disabled:opacity-40 ${
              tabChangedNotice
                ? 'bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-950'
                : 'text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
            }`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isExtracting ? 'animate-spin' : ''}`} />
          </button>
        </div>
      )}

      {/* Clear Top Daily Quota Bar */}
      {!isSettingsOpen && dailyUsage && (
        (() => {
          const pct = getUsagePercent(dailyUsage);
          const rateSecondsLeft = dailyUsage.rateLimitedUntil
            ? Math.max(0, Math.ceil((dailyUsage.rateLimitedUntil - nowMs) / 1000))
            : 0;
          const resetIn = formatTimeUntilDailyReset();
          const barColor =
            dailyUsage.exhausted || pct >= 95
              ? 'bg-rose-500'
              : rateSecondsLeft > 0 || pct >= 75
                ? 'bg-amber-500'
                : 'bg-zinc-900 dark:bg-zinc-200';

          return (
            <div className="mt-2 space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span
                  className={
                    dailyUsage.exhausted
                      ? 'font-semibold text-rose-600 dark:text-rose-400'
                      : rateSecondsLeft > 0
                        ? 'font-semibold text-amber-600 dark:text-amber-400'
                        : 'font-medium text-zinc-600 dark:text-zinc-400'
                  }
                >
                  {dailyUsage.exhausted
                    ? `Daily limit reached (${dailyUsage.requests}/${dailyUsage.estimatedLimit})`
                    : rateSecondsLeft > 0
                      ? `Rate limit · wait ${rateSecondsLeft}s`
                      : `Daily quota: ${dailyUsage.requests}/${dailyUsage.estimatedLimit} (${pct}%)`}
                </span>
                <span className="text-zinc-400 dark:text-zinc-500">Resets in {resetIn}</span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                  style={{ width: `${Math.max(pct, dailyUsage.requests > 0 ? 3 : 0)}%` }}
                />
              </div>
            </div>
          );
        })()
      )}
    </header>
  );
};
