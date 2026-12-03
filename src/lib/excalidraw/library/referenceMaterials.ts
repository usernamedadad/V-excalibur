import { catalogItems } from './catalog';
import { metadataTerms, normalizeLibraryName, type DesignLibraryItem, type LibraryMetadata } from './metadata';
import { matchesLibraryTerm } from './matchTerm';
import { materialScopeText } from './materialScopeText';
import { inMaterialScope, materialContexts, materialPolicy } from './curation';
import {builtinDefinition,activeBuiltin} from './builtinSelection';
import { materialEcosystem, productCandidateInScope } from './productScope';
import { removedBuiltinItem } from './removedBuiltins';

const referencePacks = new Set(['logos', 'more-logos', 'tool-logos', 'kubernetes', 'azure', 'aws',
  'software-logos','technology-logos','data-science-logos','it-tools-logos','aws-serverless','common-web-apps','microsoft-apps','microsoft-365','software-architecture','aws-architecture','google-cloud','system-design']);
const subjectPacks = new Set(['biology','electrical','network-locations','expressive-people','drwnio-storytelling','drwnio-hardware',
  'awesome-icons','algorithms','database-engineering','computers','logic-gates','circuit-components','bpmn-notation','dfd-notation','messaging-parts','office-objects',
  'virtual-machine','virtualization','rack-hardware','vmware-network-details']);

/** Built-in artwork whose identity, notation or authored illustration is worth
 * retrieving rather than using a generic icon as a substitute for any subject. */
export function isReferenceMaterial(id: string): boolean {
  const item = catalogItems.get(id);
  if (!item) return false;
  // A complete authored depiction may be useful even when primitives could
  // express the same object. Keep subject matching separate from simplicity.
  if (item.packId==='it'&&activeBuiltin(id)) return true;
  if (item.packId==='developer-icons'&&activeBuiltin(id)) return true;
  if (referencePacks.has(item.packId)||item.packId.startsWith('azure-')||materialEcosystem(item)) return true;
  if (subjectPacks.has(item.packId)) return true;
  if (item.packId === 'network') return item.itemIndex !== 0; // Qualified network hardware, not a generic service illustration.
  if (item.packId === 'architecture') return activeBuiltin(id);
  if (item.packId === 'data-sources') return item.itemIndex <= 1; // GraphQL and Kafka, not the mixed-source collage.
  if (item.packId === 'developer-icons') return item.itemIndex >= 19; // Named file formats, languages and tools.
  if (item.packId === 'people') return item.itemIndex > 0;
  return item.packId === 'it' && item.itemIndex >= 26; // Standard BPMN notation; still subject to topic scope.
}

export function requestsStockArtwork(prompt: string, item: Pick<DesignLibraryItem,'libraryItemId'|'name'|'aliases'>) {
  const terms = [item.name, ...(item.aliases || []), ...(materialPolicy(item.libraryItemId)?.aliases || [])].map(normalizeLibraryName);
  return prompt.split(/[，,。.;；\n]/).some(clause => /素材库|库存素材|\blibrary\b|\bstock\s+(?:icon|asset)\b/i.test(clause)
    && terms.some(term => matchesLibraryTerm(clause, term)));
}

/** A fixed diagram stays available to manual/explicit users, without becoming
 * a generic icon for a diagram of different data. Existing preferences survive. */
export function usableLibraryTemplate(item:Pick<DesignLibraryItem,'libraryItemId'|'name'|'aliases'>,prompt:string,keep=false){
  return !builtinDefinition(item.libraryItemId)?.template||keep
    ||matchesLibraryTerm(prompt,normalizeLibraryName(item.name))||requestsStockArtwork(prompt,item);
}

function matchesSubject(item: DesignLibraryItem, prompt: string) {
  const policy = materialPolicy(item.libraryItemId);
  if(policy?.contextRequired&&!inMaterialScope(policy,materialContexts(prompt)))return false;
  const exactDepiction=builtinDefinition(item.libraryItemId)?.depictionTerms;
  if(exactDepiction)return exactDepiction.some(term=>matchesLibraryTerm(prompt,normalizeLibraryName(term)));
  // Reviewed appearance takes precedence over broad legacy names like Device.
  if (policy?.depictionFor) return policy.depictionFor.test(prompt);
  const productMatch = productCandidateInScope(item, prompt);
  if (productMatch !== undefined) return productMatch;
  const terms = (policy?.explicitTerms || metadataTerms({ name: item.name, aliases: item.aliases || [] }))
    .map(normalizeLibraryName);
  if (terms.some(term => matchesLibraryTerm(prompt, term))) return true;
  const source = catalogItems.get(item.libraryItemId);
  if (!source) return true;
  if(source.packId==='it'||source.packId==='developer-icons'&&source.itemIndex<40
    ||source.packId==='architecture'&&source.itemIndex>5)return false;
  const product = referencePacks.has(source.packId) || source.packId === 'architecture' && source.itemIndex <= 2
    || source.packId === 'data-sources' && source.itemIndex <= 1;
  if (!product) return isReferenceMaterial(item.libraryItemId) && inMaterialScope(policy, materialContexts(prompt));
  // A technology ecosystem may need product references. A generic system
  // diagram alone is not a request for arbitrary vendors or deployment tools.
  const contexts = materialContexts(prompt);
  if(['aws','aws-serverless','aws-architecture'].includes(source.packId))return contexts.has('aws');
  if(source.packId==='google-cloud')return contexts.has('gcp');
  if(source.packId==='software-architecture')return false; // Reviewed depiction terms are required above.
  return contexts.has('software') || source.packId === 'kubernetes' && contexts.has('containers')
    || source.packId === 'azure' && contexts.has('azure') || source.packId === 'aws' && contexts.has('aws');
}

/** Filter only AI suggestions. Existing instances, personal artwork, explicit
 * stock requests and user preferences remain available; source packs stay intact. */
export function referenceMaterialCandidates(items: DesignLibraryItem[], prompt: string,
  metadata: Record<string, LibraryMetadata> = {}, retainedIds: readonly string[] = []): DesignLibraryItem[] {
  prompt = materialScopeText(prompt);
  const retained = new Set(retainedIds);
  return items.filter(item => usableLibraryTemplate(item,prompt,retained.has(item.libraryItemId)||!!metadata[item.libraryItemId]?.preferred)
    && !removedBuiltinItem(item.libraryItemId) && (!catalogItems.has(item.libraryItemId) || retained.has(item.libraryItemId)
    || metadata[item.libraryItemId]?.preferred || requestsStockArtwork(prompt, item) || activeBuiltin(item.libraryItemId)&&matchesSubject(item, prompt)));
}
