import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { catalogItems } from './catalog';
import { builtinDefinition } from './builtinSelection';
import { browseCategory } from './browseCategories';
import { selectLibraryCandidates } from './candidates';

it('offers editable FastConnect artwork through OCI browsing and model discovery', () => {
  const id = 'lib-system-symbols-10';
  const item = catalogItems.get(id)!;
  const source = JSON.parse(readFileSync('public/libraries/system-symbols.excalidrawlib', 'utf8'));
  const elements = source.libraryItems[item.itemIndex].elements;
  expect(elements.length).toBeGreaterThan(1);
  expect(elements.every((part: { type: string }) => part.type !== 'text' && part.type !== 'image')).toBe(true);
  expect(browseCategory(id)).toBe('oci');
  expect(builtinDefinition(id)?.appearance).toContain('不是 Oracle 官方产品标志');
  const candidates = selectLibraryCandidates([{ id, name: item.name, elements }], {},
    'Draw OCI + Azure hybrid cross-cloud architecture with FastConnect peering');
  expect(candidates.map(value => value.libraryItemId)).toContain(id);
});
