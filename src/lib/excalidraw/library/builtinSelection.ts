import selection from '../../../../public/libraries/selection.json';
import { removedBuiltinItem } from './removedBuiltins';

type Definition = { active: boolean; family: string; name?: string; aliases?: string[]; priority?:number; introducedIn?:number;
  appearance?: string; depictionTerms?: string[]; searchTerms?: string[]; captionIds?: string[]; captionText?:Record<string,string>; preserveWordmark?: boolean; tintable?: boolean; template?:boolean };
const definitions = selection.items as Record<string, Definition>;
const draftElementGroups = new Set(['akgWPeEqUSVBryOTLtl5B', 'X58nf_bMj2CIOdKUP6jE6']);
const manganeseLabel = 'WZIZhTBtVHMXwZ6t3gUAL';

export const builtinDefinition = (id: string) => definitions[id];
export const activeBuiltin = (id: string) => !removedBuiltinItem(id) && definitions[id]?.active !== false;
export const visibleBuiltin = (id:string,preferred=false) => !removedBuiltinItem(id) && (preferred||activeBuiltin(id));

/** Curate the working library without rewriting source packs or saved scenes.
 * Exact reviewed source text IDs keep brand wordmarks and personal text intact. */
export function prepareBuiltinItem<T extends { id: string; elements?: unknown; name?: string }>(item: T): T {
  const definition = definitions[item.id];
  if (!definition || !Array.isArray(item.elements)) return item;
  const periodicTable = item.id === 'lib-periodic-table-0';
  const captions = new Set(definition.captionIds || []);
  const removed = new Set(item.elements.filter(value => {
    const part = value as { id?: string; type?: string; text?: string; groupIds?: readonly string[] };
    if (periodicTable && part.groupIds?.some(group => draftElementGroups.has(group))) return true;
    return part.type === 'text' && !!part.id && captions.has(part.id) && part.text===definition.captionText?.[part.id];
  }).map(value => (value as { id: string }).id));
  const elements = item.elements.filter(value => !removed.has((value as { id: string }).id)).map(value => {
    const part = value as { id?: string; text?: string; boundElements?: { id: string }[] | null };
    if (periodicTable && part.id === manganeseLabel && part.text === 'Mg') {
      return { ...part, text: 'Mn', originalText: 'Mn' };
    }
    if (!removed.size || !Array.isArray(part.boundElements)) return value;
    return { ...part, boundElements: part.boundElements.filter(binding => !removed.has(binding.id)) };
  });
  return { ...item, ...(definition.name ? { name: definition.name } : {}), elements } as T;
}
