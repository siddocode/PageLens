export type QuickActionId =
  | 'contacts'
  | 'summarize'
  | 'explain_simply'
  | 'key_takeaways'
  | 'explain_terms';

export interface QuickActionTemplate {
  id: QuickActionId;
  label: string;
  shortLabel: string;
  prompt: string;
  isGlobalCoverage: boolean;
}

export const QUICK_ACTIONS: readonly QuickActionTemplate[] = [
  {
    id: 'summarize',
    label: 'Summarize page',
    shortLabel: 'Summarize',
    prompt:
      'Provide a clear, structured summary of this webpage. Include the main topic, core arguments or details, and conclusion, with inline source citations.',
    isGlobalCoverage: true,
  },
  {
    id: 'explain_simply',
    label: 'Explain simply',
    shortLabel: 'Explain simply',
    prompt:
      'Explain the main ideas of this webpage in simple, everyday language as if explaining to a curious non-expert. Clearly separate facts from the page (with citations) from any helpful analogies.',
    isGlobalCoverage: true,
  },
  {
    id: 'key_takeaways',
    label: 'Key takeaways',
    shortLabel: 'Key takeaways',
    prompt:
      'Extract the most important key takeaways from this webpage as concise bullet points, citing the exact source section for each point.',
    isGlobalCoverage: true,
  },
  {
    id: 'explain_terms',
    label: 'Technical terms',
    shortLabel: 'Define terms',
    prompt:
      'Identify the key technical terms, acronyms, or domain-specific concepts mentioned on this webpage and explain what each means in context, with citations.',
    isGlobalCoverage: true,
  },
  {
    id: 'contacts',
    label: 'Export all contacts',
    shortLabel: 'Contacts',
    prompt: 'Export all contacts',
    isGlobalCoverage: false,
  },
] as const;

export function getQuickAction(id: QuickActionId): QuickActionTemplate | undefined {
  return QUICK_ACTIONS.find((a) => a.id === id);
}

