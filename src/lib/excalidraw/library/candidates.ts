import {MAX_DESIGN_LIBRARY_ITEMS} from './limits';
import { catalogItems } from "./catalog";
import type { LocalLibraryItem } from "../../local/database";
import { metadataTerms, normalizeLibraryName, type DesignLibraryItem, type LibraryMetadata } from "./metadata";
import { matchesLibraryTerm } from "./matchTerm";
import { inMaterialScope, materialContexts, materialPolicy } from './curation';
import { visibleLibraryArtwork } from './visibleArtwork';
import { materialScopeText } from './materialScopeText';
import { referenceMaterialCandidates,requestsStockArtwork,usableLibraryTemplate } from './referenceMaterials';
import {activeBuiltin,prepareBuiltinItem} from './builtinSelection';
import { mentionsProduct } from './productScope';
import { removedBuiltinItem } from './removedBuiltins';

const nativeTypes = new Set(["rectangle", "ellipse", "diamond", "line", "arrow", "text", "freedraw"]);
const purposes: [RegExp, RegExp][] = [
  [/编程工具|开发工具|代码编辑器|\bIDE\b|programming tools|development tools/i, /vscode|visual studio|intellij|webstorm|eclipse|github|gitlab/i],
  [/容器|container|docker/i, /docker|kubernetes/i],
  [/用户|人员|团队|people|users?\b|team/i, /^(user|users|person|people|team)$/i],
  [/服务器|设备|终端|server|device/i, /^(server|device|computer)$/i],
  [/数据库|database|存储/i, /database|storage|mysql|postgres|redis|mongodb/i],
  [/云服务|云架构|cloud/i, /aws|azure|cloud|ec2|s3/i],
];
export function relevantLibraryItem(item: {name:string;aliases?:string[]}, prompt: string) {
  if (metadataTerms({name:item.name,aliases:item.aliases || []}).some(term => term.length > 1 && matchesLibraryTerm(prompt, term))) return true;
  return purposes.some(([subject, names]) => subject.test(prompt) && names.test([item.name,...(item.aliases || [])].join(' ')));
}
export function nativeLibraryBounds(elements: readonly Record<string, unknown>[]) {
  if (!elements.length || elements.some(element => !nativeTypes.has(String(element.type)))) return null;
  const visible = visibleLibraryArtwork(elements);
  if (!visible.length) return null;
  const xs = visible.flatMap(element => [Number(element.x), Number(element.x) + Number(element.width)]);
  const ys = visible.flatMap(element => [Number(element.y), Number(element.y) + Number(element.height)]);
  if ([...xs, ...ys].some(value => !Number.isFinite(value))) return null;
  const width = Math.max(...xs) - Math.min(...xs), height = Math.max(...ys) - Math.min(...ys);
  return width > 0 && height > 0 && width <= 60_000 && height <= 60_000 ? { width, height } : null;
}

/** Resolve personal preferences before the model sees the candidates. No geometry is uploaded. */
export function selectLibraryCandidates(items: readonly LocalLibraryItem[], metadata: Record<string, LibraryMetadata>, prompt = "",
  retainedIds: readonly string[] = [], options: { includeGeneric?: boolean;includeArchived?:boolean; catalogue?:boolean } = {}) {
  prompt = materialScopeText(prompt);
  const categories = materialContexts(prompt);
  const retained = new Set(retainedIds);
  const named = items.flatMap(source => {
    if (removedBuiltinItem(source.id)) return [];
    const builtin = catalogItems.get(source.id), saved = metadata[source.id], policy = materialPolicy(source.id);
    // Curated identities must survive raw imported pack titles (e.g. Lambda).
    // Explicit user metadata still takes precedence over the built-in catalogue.
    const name = saved?.name || policy?.name || builtin?.name || (typeof source.name === "string" ? source.name.trim() : "");
    if (!name || name.length > 80 || !source.id || source.id.length > 120) return [];
    const aliases = saved?.aliases || policy?.aliases || [];
    // A fixed diagram is not a parameterized icon for arbitrary user data.
    // Keep it in manual browsing and explicit stock requests, not generic retrieval.
    if(!usableLibraryTemplate({libraryItemId:source.id,name,aliases},prompt,retained.has(source.id)||!!saved?.preferred))return [];
    // Archived retrieval is opt-in for controlled comparisons; ordinary requests
    // retain only explicit stock requests, existing instances or user preferences.
    if (!activeBuiltin(source.id) && !options.includeArchived && !retained.has(source.id) && !saved?.preferred
      && !requestsStockArtwork(prompt,{libraryItemId:source.id,name,aliases})) return [];
    const terms = saved ? [name, ...aliases] : policy?.explicitTerms || [name, ...aliases];
    const explicit = terms.some(term => matchesLibraryTerm(prompt, normalizeLibraryName(term))) || mentionsProduct({ name, aliases }, prompt);
    if (!options.catalogue && !retained.has(source.id) && !saved?.preferred && !explicit && !inMaterialScope(policy, categories)) return [];
    const item = prepareBuiltinItem(source);
    const bounds = nativeLibraryBounds(Array.isArray(item.elements) ? item.elements as Record<string, unknown>[] : []);
    if (!bounds) return [];
    return [{ libraryItemId: item.id, name, ...bounds, aliases, explicit,
      ...(policy?.appearance ? { appearance: policy.appearance } : {}),
      family: saved ? normalizeLibraryName(name) : policy?.family || normalizeLibraryName(name), priority: policy?.priority || 0,
      retained: retained.has(item.id), preferred: saved?.preferred || false, personal: !builtin, updatedAt: saved?.updatedAt || 0 }];
  });
  // Newest explicit preference wins. Turning it off restores the built-in default.
  named.sort((a, b) => Number(b.retained) - Number(a.retained) || Number(b.preferred) - Number(a.preferred) || Number(a.personal) - Number(b.personal)
    || Number(b.explicit) - Number(a.explicit) || b.updatedAt - a.updatedAt || b.priority - a.priority || a.libraryItemId.localeCompare(b.libraryItemId));
  const preferredTerms = new Set<string>(), names = new Set<string>(), families = new Set<string>();
  const candidates = named.filter(item => {
    const terms = metadataTerms(item), key = normalizeLibraryName(item.name);
    if(options.catalogue){
      if(!item.retained&&!item.preferred&&terms.some(term=>preferredTerms.has(term)))return false;
      if(item.preferred)terms.forEach(term=>preferredTerms.add(term));
      return true;
    }
    const duplicateName = names.has(key) && (!item.explicit || item.personal);
    if (!item.retained && !item.preferred && (terms.some(term => preferredTerms.has(term)) || duplicateName || !item.explicit && families.has(item.family))) return false;
    names.add(key); families.add(item.family);
    if (item.preferred) terms.forEach(term => preferredTerms.add(term));
    return true;
  });
  // Bound large imported libraries without losing explicitly mentioned or preferred items first.
  const relevance = new Map(candidates.map(item => [item.libraryItemId, {
    mentioned: Number(metadataTerms(item).some(term => matchesLibraryTerm(prompt, term))),
    relevant: Number(relevantLibraryItem(item, prompt)),
  }]));
  candidates.sort((a, b) => Number(b.retained) - Number(a.retained)
    || relevance.get(b.libraryItemId)!.mentioned - relevance.get(a.libraryItemId)!.mentioned || Number(b.preferred) - Number(a.preferred)
    || relevance.get(b.libraryItemId)!.relevant - relevance.get(a.libraryItemId)!.relevant);
  if(options.catalogue&&candidates.length>MAX_DESIGN_LIBRARY_ITEMS)throw new Error('当前启用素材过多，请减少启用项后重试');
  const scoped = candidates.slice(0, options.catalogue?MAX_DESIGN_LIBRARY_ITEMS:500).map(({ libraryItemId, name, aliases, appearance, width, height }): DesignLibraryItem =>
    ({ libraryItemId, name, width, height, ...(aliases.length ? { aliases } : {}), ...(appearance ? { appearance } : {}) }));
  // The full scoped list remains accessible for controlled comparisons. Ordinary
  // generation retrieves specific reference artwork rather than generic substitutes.
  return options.catalogue || options.includeGeneric ? scoped : referenceMaterialCandidates(scoped, prompt, metadata, retainedIds);
}
