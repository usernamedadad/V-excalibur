export type GuideBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'heading'; text: string }
  | { type: 'list'; items: string[]; ordered?: boolean }
  | { type: 'table'; headings: string[]; rows: string[][] }
  | { type: 'note'; title: string; text: string }
  | { type: 'links'; items: { label: string; href: string }[] };

// Reading content stays separate from the small topic index used by the home menu.
export type GuideContent = Record<string, GuideBlock[]>;
