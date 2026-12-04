import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy } from 'lucide-react';
import type { CitationRef } from '../modules/citations/types';
import { CitationChip } from './CitationChip';

interface MarkdownRendererProps {
  content: string;
  citations?: CitationRef[];
  onCitationClick: (citation: CitationRef) => void;
}

const INLINE_CITATION_SPLIT_RE = /(\[S\d+\])/g;

function renderWithInlineCitations(
  children: React.ReactNode,
  citationMap: Map<string, CitationRef>,
  onCitationClick: (citation: CitationRef) => void,
): React.ReactNode {
  return React.Children.map(children, (child) => {
    if (typeof child !== 'string') return child;
    const parts = child.split(INLINE_CITATION_SPLIT_RE);
    if (parts.length === 1) return child;

    return parts.map((part, idx) => {
      const match = /^\[(S\d+)\]$/.exec(part);
      if (match) {
        const ref = citationMap.get(match[1]!);
        if (ref) {
          return (
            <CitationChip
              key={`${ref.sourceId}-${idx}`}
              citation={ref}
              inline
              onClick={onCitationClick}
            />
          );
        }
        return null;
      }
      return part;
    });
  });
}

const CodeBlock: React.FC<{ className?: string; children?: React.ReactNode }> = ({
  className,
  children,
}) => {
  const [copied, setCopied] = useState(false);
  const codeText = String(children ?? '').replace(/\n$/, '');
  const language = className?.replace(/^language-/, '') ?? '';

  const handleCopy = () => {
    navigator.clipboard.writeText(codeText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="my-2 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-950 text-zinc-100 dark:border-zinc-800">
      <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/70 px-2.5 py-1 text-[10px] text-zinc-400">
        <span>{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-zinc-300 hover:bg-zinc-800 hover:text-white"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-2.5 text-[11px] leading-relaxed">
        <code>{codeText}</code>
      </pre>
    </div>
  );
};

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  citations,
  onCitationClick,
}) => {
  const citationMap = React.useMemo(() => {
    const map = new Map<string, CitationRef>();
    for (const c of citations ?? []) {
      map.set(c.sourceId, c);
    }
    return map;
  }, [citations]);

  return (
    <div className="space-y-2 text-[13px] leading-relaxed text-zinc-800 dark:text-zinc-200">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => (
            <p className="leading-relaxed">
              {renderWithInlineCitations(children, citationMap, onCitationClick)}
            </p>
          ),
          li: ({ children }) => (
            <li className="leading-relaxed">
              {renderWithInlineCitations(children, citationMap, onCitationClick)}
            </li>
          ),
          ul: ({ children }) => <ul className="list-disc space-y-1 pl-4">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal space-y-1 pl-4">{children}</ol>,
          h1: ({ children }) => (
            <h3 className="mt-2 text-sm font-semibold text-zinc-950 dark:text-white">{children}</h3>
          ),
          h2: ({ children }) => (
            <h3 className="mt-2 text-[13px] font-semibold text-zinc-950 dark:text-white">
              {children}
            </h3>
          ),
          h3: ({ children }) => (
            <h4 className="mt-1.5 text-[12px] font-semibold text-zinc-900 dark:text-zinc-100">
              {children}
            </h4>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold text-zinc-950 dark:text-white">
              {renderWithInlineCitations(children, citationMap, onCitationClick)}
            </strong>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-zinc-400 pl-2.5 text-zinc-600 italic dark:border-zinc-600 dark:text-zinc-400">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="my-2 overflow-x-auto rounded-md border border-zinc-200 dark:border-zinc-800">
              <table className="w-full border-collapse text-left text-[11px]">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border-b border-zinc-200 bg-zinc-100 px-2 py-1 font-semibold dark:border-zinc-800 dark:bg-zinc-900">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-b border-zinc-100 px-2 py-1 dark:border-zinc-800/60">
              {renderWithInlineCitations(children, citationMap, onCitationClick)}
            </td>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-900 underline decoration-zinc-400 underline-offset-2 hover:decoration-zinc-900 dark:text-zinc-100 dark:decoration-zinc-500"
            >
              {children}
            </a>
          ),
          code: ({ className, children, ...props }) => {
            const isBlock = Boolean(className) || String(children).includes('\n');
            if (isBlock) {
              return <CodeBlock className={className}>{children}</CodeBlock>;
            }
            return (
              <code
                className="rounded bg-zinc-200/70 px-1 py-0.5 font-mono text-[11px] text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
                {...props}
              >
                {children}
              </code>
            );
          },
          pre: ({ children }) => <>{children}</>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};
