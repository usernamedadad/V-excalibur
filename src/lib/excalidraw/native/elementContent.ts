import type {SceneElement} from './design';

/** Excalidraw refreshes from versions, while our preview filters by content.
 * Both must consider the same authored fields, including strokes and bindings. */
export function elementContent(element:SceneElement):string{
  return JSON.stringify(Object.fromEntries(Object.entries(element)
    .filter(([field])=>!['seed','version','versionNonce','updated','index'].includes(field))
    .sort(([a],[b])=>a.localeCompare(b))));
}
