import { z } from 'zod';
import { callLLMStream } from './aiService';
import type { LLMRuntimeConfig } from './requestModelConfig';
import type { NativeDesign } from '@/lib/excalidraw/native/design';
import { readSse } from '@/lib/excalidraw/native/sse';
import { nativeGenerationTimeoutMs, type ReasoningEffort } from '@/lib/shared/reasoning';
import type { DesignLibraryItem } from '@/lib/excalidraw/library/metadata';
import { recordExperienceUsage } from './experience/modelPolicy';

const reviewSchema = z.object({ ok: z.boolean(), issues: z.array(z.object({
  requirement: z.string().min(1).max(600), problem: z.string().min(1).max(500),
})).max(5) }).strict();
export type NativeSceneReview = z.infer<typeof reviewSchema>;
const reviewPrompt = `核对原始用户要求与已生成的可编辑图形是否一致。只返回 JSON {"ok":true,"issues":[]} 或 {"ok":false,"issues":[{"requirement":"逐字引用用户要求","problem":"具体缺项或错误"}]}。
这是内容验收，不是重新设计。只有实际违反用户要求或缺少使其成立的必要关系时才报错，不以自己的审美或另一种模板否决结果。检查是否只有标题/空框却没有主体；用户点名的主体、关系、方向、分支、关键视觉特征和禁用要求是否保留。图形存在不等于语义正确。
图库图形应描绘主体或合适的常规符号；不能把主体可能使用的功能、附件或相关物品当作主体。允许跨语言和通用同义表示，不要求名称字面一致；没有合适素材时应自行绘制可辨识的基础图形。不要强制图库比例或套指定名单。对于含义不明的候选，不得凭名字臆测它的具体外观。
普通图应有必要的连接；装饰性关联不能当成用户要求。正式流程/时序图必须保留分支和返回目标。用户要求业务图标或特定插画时，纯文字卡片不等价。编辑模式只核对用户本次要求及未改部分的保留，不借机重画旧图或追究旧图无关问题。
每个 issue.requirement 必须是原始请求的连续原文，不支持的批评不列入。最多五个具体问题。不要输出思考过程、Markdown 或修正后的图形。`;

/** Semantic review is model-based and fallible; it is not reported as a
 * deterministic proof of visual quality. No domain names or asset lookup rules. */
export async function reviewNativeScene(prompt: string, mode: 'generate' | 'edit', design: NativeDesign,
  library: DesignLibraryItem[], config: LLMRuntimeConfig, effort: ReasoningEffort, signal: AbortSignal): Promise<NativeSceneReview> {
  const fields = ['id', 'type', 'x', 'y', 'width', 'height', 'text', 'label', 'points', 'children', 'groupIds',
    'libraryItemId', 'connection', 'start', 'end', 'startArrowhead', 'endArrowhead', 'portLayout'];
  const compact = (element: Record<string, unknown>) => Object.fromEntries(fields.filter(key => element[key] !== undefined).map(key => [key, element[key]]));
  const stream = await callLLMStream([{ role: 'system', content: reviewPrompt }, { role: 'user', content: JSON.stringify({
    request: prompt, mode, title: design.title, changed: [...design.changes.values()].map(compact), removed: [...design.removed],
    ...(mode === 'edit' ? { previous: [...design.base.values()].map(compact) } : {}),
    availableLibrary: library.map(item => ({ libraryItemId: item.libraryItemId, name: item.name, aliases: item.aliases })),
  }) }], config, { signal, reasoningEffort: effort, maxTokens: 3000, timeoutMs: nativeGenerationTimeoutMs(effort),
    useProviderOutputLimit: true, responseFormat: { type: 'json_object' }, includeUsage: true });
  let content = '', finished = false;
  for await (const frame of readSse(stream, signal)) {
    if (frame === '[DONE]') continue;
    const data = JSON.parse(frame), choice = data.choices?.[0];
    await recordExperienceUsage(data.usage);
    if (data.error || ['length', 'max_tokens', 'content_filter'].includes(choice?.finish_reason)) throw new Error('图表内容核对未完成，原图未更改');
    if (choice?.delta?.content) content += choice.delta.content;
    if (content.length > 20000) throw new Error('图表内容核对结果过大，原图未更改');
    if (['stop', 'end_turn'].includes(choice?.finish_reason)) finished = true;
  }
  signal.throwIfAborted();
  if (!finished) throw new Error('图表内容核对连接提前结束，原图未更改');
  let value: unknown;
  try { value = JSON.parse(content); } catch { throw new Error('图表内容核对格式无效，原图未更改'); }
  const result = reviewSchema.safeParse(value);
  if (!result.success || result.data.ok !== (result.data.issues.length === 0)
    || result.data.issues.some(issue => !prompt.includes(issue.requirement))) throw new Error('图表内容核对缺少有效依据，原图未更改');
  return result.data;
}
