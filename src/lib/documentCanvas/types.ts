import { z } from 'zod';

const text = z.string().max(120_000);
const base = { id: z.string().min(1).max(120) };
export const documentBlockSchema = z.discriminatedUnion('kind', [
  z.object({ ...base, kind: z.literal('heading'), text, level: z.number().int().min(1).max(6) }),
  z.object({ ...base, kind: z.enum(['paragraph', 'quote', 'list']), text, depth: z.number().int().min(0).max(20).optional() }),
  z.object({ ...base, kind: z.literal('code'), text, language: z.string().max(80) }),
  z.object({ ...base, kind: z.literal('table'), rows: z.array(z.array(text).max(40)).min(1).max(1000) }),
  z.object({ ...base, kind: z.literal('image'), text, url: z.string().max(1_500_000) }),
  z.object({ ...base, kind: z.literal('divider') }),
]);
export const canvasDocumentSchema = z.object({
  version: z.literal(1), name: z.string().max(160), source: text, hash: z.string().length(64),
  format: z.enum(['markdown', 'text', 'code', 'docx']),
  blocks: z.array(documentBlockSchema).max(800), warnings: z.array(z.string().max(500)).max(30),
});
export type DocumentBlock = z.infer<typeof documentBlockSchema>;
export type CanvasDocument = z.infer<typeof canvasDocumentSchema>;

export const codeLanguages: Record<string, string> = {
  py: 'python', js: 'javascript', jsx: 'jsx', ts: 'typescript', tsx: 'tsx', java: 'java',
  c: 'c', h: 'c', cpp: 'cpp', cs: 'csharp', go: 'go', rs: 'rust', rb: 'ruby', php: 'php',
  sh: 'bash', ps1: 'powershell', sql: 'sql', json: 'json', yaml: 'yaml', yml: 'yaml',
  xml: 'markup', html: 'markup', htm: 'markup', css: 'css', vue: 'markup',
};
export function supportsDocumentLayout(name: string) {
  return /\.(md|markdown|txt|docx)$/i.test(name) || name.toLowerCase().split('.').pop()! in codeLanguages;
}
