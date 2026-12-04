import React from 'react';
import { ExternalLink } from 'lucide-react';

export const PrivacyBanner: React.FC = () => {
  return (
    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
      No backend server — your key and chats stay local. Questions and page excerpts are sent
      directly to Google&apos;s Gemini API (on the free tier, Google may use API data to improve
      products).{' '}
      <a
        href="https://ai.google.dev/gemini-api/terms"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-0.5 font-medium text-indigo-600 hover:underline dark:text-indigo-400"
      >
        Terms
        <ExternalLink className="h-2.5 w-2.5" />
      </a>
    </p>
  );
};
