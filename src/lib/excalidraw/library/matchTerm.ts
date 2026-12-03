import { normalizeLibraryName } from "./metadata";

/** Keep name normalization while preventing Go/Logo and C/architecture substring matches. */
export function matchesLibraryTerm(prompt: string, term: string) {
  if (!term) return false;
  if (!/^[a-z0-9+#]+$/i.test(term)) return normalizeLibraryName(prompt).includes(term);
  const escaped = [...term].map(character => character.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const expression = new RegExp(`(?:^|[^a-z0-9])${escaped.join("[\\s._-]*")}(?=$|[^a-z0-9])`, "i");
  return expression.test(prompt.normalize("NFKC"));
}
