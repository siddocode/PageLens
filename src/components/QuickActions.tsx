import React from 'react';
import { QUICK_ACTIONS, type QuickActionId } from '../modules/prompts/templates';

interface QuickActionsProps {
  disabled: boolean;
  onSelect: (actionId: QuickActionId) => void;
}

export const QuickActions: React.FC<QuickActionsProps> = ({ disabled, onSelect }) => {
  return (
    <div className="flex flex-wrap gap-1.5">
      {QUICK_ACTIONS.map((action) => (
        <button
          key={action.id}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(action.id)}
          className="rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:border-zinc-400 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-800 dark:bg-[#161618] dark:text-zinc-300 dark:hover:border-zinc-600 dark:hover:text-white"
        >
          {action.shortLabel}
        </button>
      ))}
    </div>
  );
};
