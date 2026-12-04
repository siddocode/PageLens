export interface CitationRef {
  /** Source ID such as "S1", "S2" */
  sourceId: string;
  /** Original heading under which the passage appears */
  heading: string;
  /** Live DOM data-pagelens-id for scrolling & highlighting */
  sectionId: string;
  /** Short excerpt of the cited passage */
  excerpt: string;
}

