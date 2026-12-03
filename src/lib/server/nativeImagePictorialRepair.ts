import type { NativeRecord, NativeSkeleton } from '@/lib/excalidraw/native/protocol';
import { NativeDesign } from '@/lib/excalidraw/native/design';
import type { LLMRuntimeConfig } from './requestModelConfig';
import { imageMotifCandidates, reviewImageMotifs, type ImageMotifCandidate } from './nativeImagePictorialReview';
import { redrawNativeArtwork } from './nativeMaterialRedraw';
import type { ImageProgress } from '@/lib/shared/imageWorkflow';
import type {ReasoningEffort} from '@/lib/shared/reasoning';

export function applyImageMotifPatch(elements: NativeSkeleton[], candidate: ImageMotifCandidate, patch: NativeSkeleton[]) {
  const originalIds = new Set(elements.map(e => e.id)), replaced = new Set(candidate.partIds);
  const anchor = candidate.partIds[0];
  if (!patch.length || patch[0].id !== anchor || candidate.partIds.some(id => !originalIds.has(id))
    || patch.slice(1).some(e => originalIds.has(e.id))) throw new Error('局部图案引用冲突');
  const inserted = patch.map(e => e.id);
  return elements.flatMap(e => {
    if (e.id === anchor) return patch;
    if (replaced.has(e.id)) return [];
    if (!e.children?.some(id => replaced.has(id)) && !e.contentRows?.some(row => row.some(id => replaced.has(id)))) return [e];
    const update = (ids: string[]) => [...new Set(ids.flatMap(id => replaced.has(id) ? inserted : [id]))];
    return [{ ...e, ...(e.children ? { children: update(e.children) } : {}),
      ...(e.contentRows ? { contentRows: e.contentRows.map(update) } : {}) }];
  });
}

/** Enrich a complete image draft only. Every failure retains the primary draft;
 * cancellation is authoritative and optional work shares the attachment deadline. */
export async function repairImagePictograms(records: NativeRecord[], imageDataUrl: string,
  config: LLMRuntimeConfig, signal: AbortSignal, deadline: number, progress?: (value: ImageProgress) => void,
  reasoningEffort:ReasoningEffort='default') {
  signal.throwIfAborted();
  const design = new NativeDesign([], [], []); records.forEach(r => design.accept(r)); design.assertComplete();
  const base = [...design.changes.values()], candidates = imageMotifCandidates(base);
  if (!candidates.length || deadline - Date.now() < 15000) return records;
  const optional = AbortSignal.any([signal, AbortSignal.timeout(Math.min(60000, deadline - Date.now()))]);
  try {
    progress?.({ stage: 'reviewing' });
    const repairs = await reviewImageMotifs(imageDataUrl, candidates, config, optional, Math.min(30000, deadline - Date.now() - 3000),reasoningEffort);
    let elements = base;
    for (let offset = 0; offset < Math.min(4, repairs.length); offset += 2) {
      if (deadline - Date.now() < 5000 || optional.aborted) break;
      progress?.({ stage: 'refining' });
      const batch = repairs.slice(offset, offset + 2);
      const results = await Promise.allSettled(batch.map(async repair => {
        const candidate = candidates.find(c => c.id === repair.candidateId)!;
        const first = candidate.parts[0];
        const box: NativeSkeleton = { id: first.id, type: 'rectangle', ...candidate.box,
          groupIds: first.groupIds, frameId: first.frameId, strokeColor: first.strokeColor,
          strokeWidth: first.strokeWidth, roughness: first.roughness };
        return { candidate, patch: await redrawNativeArtwork(box, repair.subject, repair.features.join('；'), config, optional,
          Math.min(40000, deadline - Date.now() - 1000),reasoningEffort) };
      }));
      signal.throwIfAborted();
      for (const result of results) {
        if (result.status !== 'fulfilled') continue;
        const proposed = applyImageMotifPatch(elements, result.value.candidate, result.value.patch);
        const check = new NativeDesign([], [], []);
        check.accept({ type: 'upsert', elements: proposed }); check.accept({ type: 'finish', title: design.title }); check.assertComplete();
        elements = proposed;
      }
    }
    if (elements === base) return records;
    return records.map(record => record.type === 'upsert' ? { ...record, elements } : record)
      .filter((record, index, all) => record.type !== 'upsert' || all.findIndex(r => r.type === 'upsert') === index);
  } catch { signal.throwIfAborted(); return records; }
}
