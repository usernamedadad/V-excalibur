import { catalogItems } from './catalog';

export type LibraryScope = 'builtin' | 'imported' | 'personal';

/** SDK status distinguishes imported libraries from locally saved selections.
 * It is a local grouping flag; it does not publish or upload any artwork. */
export function libraryScope(item: { id: string; status?: unknown }): LibraryScope {
  if (catalogItems.has(item.id)) return 'builtin';
  return item.status === 'published' ? 'imported' : 'personal';
}

/** Older browsers cached every built-in as unpublished. Correct the grouping
 * at the boundary without replacing geometry, IDs, names, or preferences. */
export function withLibraryOwnership<T extends { id: string; status?: unknown }>(item: T): T {
  return catalogItems.has(item.id) ? { ...item, status: 'published' } : item;
}
