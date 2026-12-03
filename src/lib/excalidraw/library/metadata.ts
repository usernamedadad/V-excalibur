import { z } from "zod";

const name = z.string().trim().min(1).max(80);
export const libraryMetadataSchema = z.object({
  name, aliases: z.array(name).max(10).default([]), preferred: z.boolean().default(false),
  updatedAt: z.number().finite().nonnegative(),
}).strict();
export type LibraryMetadata = z.infer<typeof libraryMetadataSchema>;
export const libraryMetadataMapSchema = z.record(z.string().min(1).max(120), libraryMetadataSchema);
export const designLibraryItemSchema = z.object({
  libraryItemId: z.string().min(1).max(120), name,
  // Curated candidates merge source names and translated search terms; their
  // transport limit is independent of the ten-alias personal editing form.
  aliases: z.array(name).max(32).optional(),
  appearance: z.string().trim().min(1).max(240).optional(),
  visualStyle: z.string().trim().min(1).max(240).optional(),
  width: z.number().finite().positive().max(60_000), height: z.number().finite().positive().max(60_000),
}).strict();
export type DesignLibraryItem = z.infer<typeof designLibraryItemSchema>;

export function normalizeLibraryName(value: string) {
  return value.normalize("NFKC").trim().toLocaleLowerCase().replace(/[\s._-]+/g, "");
}
export function metadataTerms(value: Pick<LibraryMetadata, "name" | "aliases">) {
  return [...new Set([value.name, ...value.aliases].map(normalizeLibraryName))];
}
export function parseLibraryMetadata(value: unknown): Record<string, LibraryMetadata> {
  const parsed = libraryMetadataMapSchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}
