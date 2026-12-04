import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { CitationRef } from '../modules/citations/types';

interface CitationChipProps {
  citation: CitationRef;
  inline?: boolean;
  onClick: (citation: CitationRef) => void;
}

export const CitationChip: React.FC<CitationChipProps> = ({ citation, inline, onClick }) => {
  const shortNum = citation.sourceId.replace(/^S/i, '');

  if (inline) {
    return (
      <button
        type="button"
        onClick={() => onClick(citation)}
        title={`Source ${shortNum} · ${citation.heading}\n"${citation.excerpt}"\nClick to highlight on page`}
        className="mx-0.5 inline-flex -translate-y-0.5 items-center justify-center rounded border border-zinc-300 bg-zinc-100 px-1 py-0 align-baseline text-[9px] font-semibold leading-4 text-zinc-700 transition-colors hover:border-zinc-500 hover:bg-zinc-200 hover:text-zinc-950 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:border-zinc-500 dark:hover:bg-zinc-700 dark:hover:text-white"
      >
        {shortNum}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onClick(citation)}
      title={`Jump to "${citation.heading}" on page`}
      className="group flex w-full items-start gap-2 rounded-lg border border-zinc-200/80 bg-white px-2.5 py-1.5 text-left transition-colors hover:border-zinc-400 dark:border-zinc-800 dark:bg-[#0D0D0F] dark:hover:border-zinc-600"
    >
      <span className="mt-0.5 flex h-4 min-w-4 shrink-0 items-center justify-center rounded bg-zinc-200/80 px-1 text-[10px] font-semibold text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
        {shortNum}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] font-medium text-zinc-900 dark:text-zinc-100">
          {citation.heading}
        </p>
        <p className="line-clamp-1 text-[10px] text-zinc-500 dark:text-zinc-400">
          {citation.excerpt}
        </p>
      </div>
      <ArrowUpRight className="mt-0.5 h-3 w-3 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-zinc-900 dark:group-hover:text-zinc-100" />
    </button>
  );
};
