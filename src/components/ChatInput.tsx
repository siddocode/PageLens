import React, { useEffect, useRef } from 'react';
import { ArrowUp, Square } from 'lucide-react';

interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  disabled: boolean;
  isStreaming: boolean;
  placeholder?: string;
  modelLabel?: string;
}

export const ChatInput: React.FC<ChatInputProps> = ({
  value,
  onChange,
  onSend,
  onStop,
  disabled,
  isStreaming,
  placeholder = 'Ask anything about this page…',
  modelLabel,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && !isStreaming && value.trim()) {
        onSend();
      }
    }
  };

  return (
    <div className="shrink-0 border-t border-zinc-200 bg-white px-3 py-2.5 dark:border-zinc-800/90 dark:bg-[#0D0D0F]">
      <div className="flex items-end gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-2 transition-colors focus-within:border-zinc-400 focus-within:bg-white dark:border-zinc-800 dark:bg-[#161618] dark:focus-within:border-zinc-600">
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          disabled={disabled && !isStreaming}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="max-h-32 flex-1 resize-none bg-transparent text-[13px] leading-snug text-zinc-900 placeholder:text-zinc-400 focus:outline-none disabled:opacity-50 dark:text-zinc-100 dark:placeholder:text-zinc-500"
        />

        {isStreaming ? (
          <button
            type="button"
            onClick={onStop}
            title="Stop"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-300"
          >
            <Square className="h-3 w-3 fill-current" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onSend}
            disabled={disabled || !value.trim()}
            title="Send (Enter)"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-400 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-600"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        )}
      </div>

      {modelLabel && (
        <div className="mt-1.5 flex items-center justify-end px-0.5 text-[10px] text-zinc-400 dark:text-zinc-500">
          <span className="truncate">{modelLabel}</span>
        </div>
      )}
    </div>
  );
};
