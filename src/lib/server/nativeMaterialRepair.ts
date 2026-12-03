import type { NativeSkeleton } from '@/lib/excalidraw/native/protocol';
import type { DesignLibraryItem } from '@/lib/excalidraw/library/metadata';
import type { LLMRuntimeConfig } from './requestModelConfig';
import { materialReviewSubjects, reviewNativeMaterials } from './nativeMaterialReview';
import { redrawNativeMaterial } from './nativeMaterialRedraw';
import type { ReasoningEffort } from '@/lib/shared/reasoning';

/** Optional enrichment of an already complete draft. Any enrichment failure
 * keeps drawable content; only cancellation interrupts the primary request. */
export async function repairNativeMaterials(elements: NativeSkeleton[], library: DesignLibraryItem[],
  config: LLMRuntimeConfig, signal: AbortSignal, reasoningEffort: ReasoningEffort = 'default') {
  const patches: NativeSkeleton[] = [], replacements = new Map<string, NativeSkeleton[]>();
  try {
    const subjects = materialReviewSubjects(elements, library);
    const verdicts = await reviewNativeMaterials(subjects, config, signal, reasoningEffort);
    for (const verdict of verdicts.filter(v => v.verdict === 'mismatch' && v.drawing.trim()).slice(0, 2)) {
      const instance = elements.find(e => e.id === verdict.instanceId)!;
      const subject = subjects.find(s => s.instanceId === verdict.instanceId)!;
      try {
        const patch = await redrawNativeMaterial(instance, subject.subjectLabels.join(' / '), verdict.drawing, config, signal,reasoningEffort);
        if (patch.slice(1).some(part => elements.some(old => old.id === part.id))) continue;
        replacements.set(instance.id, patch); patches.push(...patch);
      } catch (error) {
        signal.throwIfAborted();
        // Do not send another optional request after access or quota denial.
        if (error instanceof Error && 'status' in error && [401, 403, 429].includes(Number(error.status))) throw error;
      }
    }
  } catch { signal.throwIfAborted(); }
  return { elements: elements.flatMap(e => replacements.get(e.id) || [e]), patches };
}
