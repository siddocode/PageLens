import React, { useState } from 'react';
import { Check, Copy, RotateCcw, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import type { ChatMessage } from '../modules/chat/types';
import type { CitationRef } from '../modules/citations/types';
import { CitationChip } from './CitationChip';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ChatBubbleProps {
  message: ChatMessage;
  isLatestAssistant: boolean;
  isGenerating: boolean;
  onCitationClick: (citation: CitationRef) => void;
  onRegenerate: () => void;
  onOpenSettings: () => void;
}

export const ChatBubble: React.FC<ChatBubbleProps> = ({
  message,
  isLatestAssistant,
  isGenerating,
  onCitationClick,
  onRegenerate,
  onOpenSettings,
}) => {
  const [copied, setCopied] = useState(false);
  const [sourcesExpanded, setSourcesExpanded] = useState(false);

  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-zinc-900 px-3.5 py-2 text-[13px] leading-relaxed text-white dark:bg-zinc-100 dark:text-zinc-950">
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
        </div>
      </div>
    );
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  const hasCitations = Boolean(message.citations && message.citations.length > 0);

  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5">
      <div className="w-full rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-3 dark:border-zinc-800/80 dark:bg-[#161618]">
        {message.error ? (
          <div className="space-y-2 text-xs text-rose-600 dark:text-rose-400">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <p className="leading-relaxed">{message.error}</p>
            </div>
            {/quota|rate limit|api key|model/i.test(message.error) && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-[11px] font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Switch model in Settings
              </button>
            )}
          </div>
        ) : message.localExport ? (
          <div className="overflow-x-auto text-xs">
            {message.content.includes('\t') && (
              <div className="sticky left-0 mb-1 flex items-center justify-between gap-2">
                <span>{message.content.split('\n').length - 1} contacts</span>
                <button type="button" onClick={handleCopy} className="rounded border px-2 py-1">
                  {copied ? 'Rows copied' : 'Copy all rows'}
                </button>
              </div>
            )}
            <table className="w-full text-left">
              <tbody>
                {message.content.split('\n').map((line, index) => (
                  <tr key={index} className="border-b border-zinc-200 last:border-0 dark:border-zinc-800">
                    {line.split('\t').map((value, column) => index === 0
                      ? <th key={column} className="py-2 pr-3">{value}</th>
                      : <td key={column} className="min-w-28 max-w-64 break-words py-2 pr-3">{value || '—'}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : message.content ? (
          <MarkdownRenderer
            content={message.content}
            citations={message.citations}
            onCitationClick={onCitationClick}
          />
        ) : (
          <div className="flex items-center gap-1.5 py-1">
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.2s]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.1s]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400" />
          </div>
        )}

        {message.isStreaming && message.content && (
          <span className="ml-1 inline-block h-3 w-1 animate-pulse rounded-xs bg-zinc-500 align-middle dark:bg-zinc-400" />
        )}

        {/* Collapsible Sources */}
        {!message.isStreaming && hasCitations && (
          <div className="mt-3 border-t border-zinc-200/80 pt-2 dark:border-zinc-800/80">
            <button
              type="button"
              onClick={() => setSourcesExpanded((v) => !v)}
              className="flex w-full items-center justify-between text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
            >
              <span>
                {message.citations!.length}{' '}
                {message.citations!.length === 1 ? 'source' : 'sources'}
              </span>
              {sourcesExpanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            {sourcesExpanded && (
              <div className="mt-1.5 space-y-1">
                {message.citations!.map((ref) => (
                  <CitationChip key={ref.sourceId} citation={ref} onClick={onCitationClick} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Subtle Action Row */}
      {!message.isStreaming && (message.content || message.error) && (
        <div className="flex items-center gap-1 px-0.5">
          {message.content && (
            <button
              type="button"
              onClick={handleCopy}
              title="Copy answer"
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-emerald-500" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy
                </>
              )}
            </button>
          )}

          {isLatestAssistant && !isGenerating && (
            <button
              type="button"
              onClick={onRegenerate}
              title="Regenerate response"
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <RotateCcw className="h-3 w-3" />
              Regenerate
            </button>
          )}
        </div>
      )}
    </div>
  );
};
