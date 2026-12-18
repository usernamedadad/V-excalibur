import {requestedMaterialEcosystems} from '@/lib/excalidraw/library/productScope';
import {libraryDesignCatalog} from '@/lib/excalidraw/library/catalog';
import {neutralResolver,roleHints} from '@/lib/excalidraw/library/visualRoles';
import {matchesLibraryTerm} from '@/lib/excalidraw/library/matchTerm';
import {normalizeLibraryName} from '@/lib/excalidraw/library/metadata';

export function nativeRoleHints(prompt:string){
  return roleHints(prompt,libraryDesignCatalog());
}

export function nativeRoleQueryHints(query:string,intent:string){
  const pool=libraryDesignCatalog();
  const resolve=neutralResolver(pool);
  const id=resolve(query,false);
  const qualified=query.trim().split(/\s+/);
  const direct=resolve(query,true);
  const contextual=/^(?:storage|realtime|edge functions?)$/i.test(query.trim());
  if(!direct && requestedMaterialEcosystems(query).length)return new Set<string>();
  const allowed=direct&&!contextual || nativeRoleHints(intent).has(id??'') &&
    (direct || matchesLibraryTerm(intent,normalizeLibraryName(qualified[0])));
  return new Set(id&&allowed?[id]:[]);
}

/** Without astronomy cues, Gemini in a technical request is not the twin
 * constellation. An explicit zodiac lookup remains a valid drawing request. */
export function nativeAssetFitsIntent(id: string, intent: string, query = ''): boolean {
  if (id !== 'lib-astronomy-5') return true;
  const gemini = /\bGemini\b|双子座/iu;
  const zodiac = /\b(?:zodiac|constellation|astronomy|astrology|horoscope)\b|星座|黄道|天文|占星|双子座/iu;
  const ai = /\b(?:AI|LLM|OCR|OpenAI|Google|language models?)\b|大模型|语言模型|多模态|识别/iu;
  if (zodiac.test(query)) return true;
  if (gemini.test(query)) return zodiac.test(intent) && !ai.test(intent);
  return !gemini.test(intent) || zodiac.test(intent);
}
