import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { ExtractionStatus } from '../modules/extraction/types';

interface ContextBarProps {
  extraction: ExtractionStatus;
  chunkCount: number;
  tabChangedNotice: boolean;
  onRefresh: () => void;
}

export const ContextBar: React.FC<ContextBarProps> = ({
  extraction,
  chunkCount,
  tabChangedNotice,
  onRefresh,
}) => {
  const isExtracting = extraction.state === 'extracting';

  return (
    <div className="shrink-0 border-b border-zinc-200/70 bg-zinc-50/60 px-3.5 py-1.5 dark:border-zinc-800/70 dark:bg-[#111113]">
      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
        <div className="truncate">
          {extraction.state === 'ready' ? (
            <span>
              {extraction.page.wordCount.toLocaleString()} words · {chunkCount}{' '}
              {chunkCount === 1 ? 'section' : 'sections'}
            </span>
          ) : extraction.state === 'extracting' ? (
            <span>Reading page…</span>
          ) : (
            <span>No page loaded</span>
          )}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isExtracting}
          title="Refresh webpage context"
          className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
            tabChangedNotice
              ? 'bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200'
              : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
          }`}
        >
          <RefreshCw className={`h-3 w-3 ${isExtracting ? 'animate-spin' : ''}`} />
          {tabChangedNotice ? 'Load page' : 'Refresh'}
        </button>
      </div>
    </div>
  );
};
