import { z } from 'zod';
import { parseReasoningEffort, type ReasoningEffort } from './reasoning';
import type { SavedInstruction } from '../savedInstructions';

export const imageProgressSchema = z.object({
  stage: z.enum(['reading', 'generating', 'reviewing', 'refining', 'assembling', 'saving']),
  index: z.number().int().min(1).max(6).optional(),
  total: z.number().int().min(1).max(6).optional(),
}).strict();
export type ImageProgress = z.infer<typeof imageProgressSchema>;
export interface ImageWorkflowOptions {
  drawingInstruction?: SavedInstruction;
  reasoningEffort?: ReasoningEffort;
  onProgress?: (progress: ImageProgress) => void;
}

/** Each image gets a bounded lifetime; a second image does not inherit the first one's spent time. */
export function imageRequestTiming(effort?: ReasoningEffort) {
  const thinking = parseReasoningEffort(effort || null) !== 'none';
  return { modelMs: thinking ? 240_000 : 180_000, requestMs: thinking ? 300_000 : 250_000 };
}
export function imageBatchTimeoutMs(count: number, effort?: ReasoningEffort, hasReferences = false) {
  const images = Math.max(1, Math.min(6, count));
  // Shared queue admission can take one minute per image. Reserve final conversion/commit separately.
  return images * (imageRequestTiming(effort).requestMs + 60_000)
    + (images > 1 || hasReferences ? 300_000 : 0) + 30_000;
}
export function imageProgressText(value: ImageProgress, en = false) {
  const stages = en ? { reading: 'Preparing image', generating: 'Generating editable diagram', reviewing: 'Checking illustrations',
    refining: 'Refining illustrations', assembling: 'Combining image results', saving: 'Saving to canvas' }
    : { reading: '准备图片', generating: '识别图片并生成可编辑图形', reviewing: '核对图案',
      refining: '局部绘制图案', assembling: '整理图片结果', saving: '保存到画布' };
  const prefix = value.index && value.total ? `${en ? 'Image' : '图片'} ${value.index} / ${value.total} · ` : '';
  return `${prefix}${stages[value.stage]}`;
}
