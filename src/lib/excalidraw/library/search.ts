import { normalizeLibraryName as normalize } from './metadata';

export function searchTerms(name: string, aliases: readonly string[] = []) {
  const terms = [name, ...aliases].map(term => term.normalize('NFKC').trim().toLowerCase()).filter(Boolean);
  const words = terms.flatMap(term => term.match(/[a-z0-9+#]+|[\p{Script=Han}]+/gu) ?? []);
  return { name: normalize(name), terms: new Set(terms.map(normalize)), words: [...new Set(words)] };
}

export function searchQuery(value: string) {
  const text = value.normalize('NFKC').trim().toLowerCase();
  return { key: normalize(text), parts: text.match(/[a-z0-9+#]+|[\p{Script=Han}]+/gu) ?? [] };
}

// A short Latin product name must match a whole word. "Go" shouldn't match "Logo".
export function searchScore(query: ReturnType<typeof searchQuery>, fields: ReturnType<typeof searchTerms>) {
  if (!query.key) return 1;
  if (fields.name === query.key) return 100;
  if (fields.terms.has(query.key)) return 95;
  if (!query.parts.length) return 0;
  let rank = 85;
  for (const part of query.parts) {
    if (fields.words.includes(part)) continue;
    if (/^[a-z0-9]{1,2}$/.test(part)) return 0;
    if (fields.words.some(word => word.startsWith(part))) rank = Math.min(rank, 70);
    else if (fields.words.some(word => word.includes(part))) rank = Math.min(rank, 50);
    else return 0;
  }
  return rank;
}
