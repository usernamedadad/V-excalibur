import { builtinDefinition } from '../../src/lib/excalidraw/library/builtinSelection';
import { libraryDesignCatalog } from '../../src/lib/excalidraw/library/catalog';
import { exactArtwork } from '../../src/lib/excalidraw/library/graph';
import { neutralResolver } from '../../src/lib/excalidraw/library/visualRoles';
import { expandFreshSkeleton } from '../../src/lib/excalidraw/native/expandSkeleton';
import { skeletonSchema, type NativeSkeleton } from '../../src/lib/excalidraw/native/protocol';
import { framePatches } from '../../src/lib/server/nativeFrameCompatibility';

type ElementInput = Record<string, unknown>;

// Only new sections go through this path. Never reinterpret a user's live elements.
export function prepareArtwork(title: string, elements: ElementInput[]) {
  const fonts = new Set<number>();
  const unmatchedArtwork: string[] = [];
  const scene = new Map<string, NativeSkeleton>();
  const names = elements.filter(e => e.type === 'library' && e.libraryItemId === undefined);
  const pool = names.length ? libraryDesignCatalog().filter(item => !builtinDefinition(item.libraryItemId)?.template) : [];
  const role = neutralResolver(pool);
  const cache = new Map<string, string | undefined>();

  function resolve(e: ElementInput): ElementInput {
    if (e.type !== 'library' || e.libraryItemId !== undefined || typeof e.name !== 'string' ||
        !e.name.trim() || e.name.length > 160) return e;
    const name = e.name.trim();
    if (!cache.has(name)) cache.set(name, role(name, true) ?? exactArtwork(name, pool, title + ' ' + name)?.libraryItemId);
    const libraryItemId = cache.get(name);
    if (libraryItemId) return {...e, libraryItemId};
    // Keep an editable, bindable subject even when no unambiguous symbol exists.
    unmatchedArtwork.push(String(e.id));
    return {...e, type:'rectangle', label:e.label ?? {text:name}};
  }

  function supportedFont(value: ElementInput) {
    const id = value.fontFamily;
    if (typeof id !== 'number' || id === 5 || id === 7) return value;
    fonts.add(id);
    return {...value, fontFamily:undefined};
  }

  for (const element of elements) {
    let value = supportedFont(resolve(element));
    if (value.label && typeof value.label === 'object' && !Array.isArray(value.label)) {
      value = {...value, label:supportedFont(value.label as ElementInput)};
    }
    for (const part of expandFreshSkeleton(value)) {
      const shape = skeletonSchema.parse(part);
      if (scene.has(shape.id)) throw Error('Duplicate shape ID: ' + shape.id);
      scene.set(shape.id, shape);
    }
  }
  for (const patch of framePatches(scene, new Set(scene.keys()))) scene.set(patch.id, patch);
  if (scene.size > 500) throw Error('Expanded scene exceeds 500 elements');
  return {shapes:[...scene.values()], fallbackFontIds:[...fonts], unmatchedArtwork};
}
