import { z } from 'zod';
import type { NativeSkeleton } from '@/lib/excalidraw/native/protocol';
import type { DesignLibraryItem } from '@/lib/excalidraw/library/metadata';
import { callLLMText } from './aiService';
import type { LLMRuntimeConfig } from './requestModelConfig';
import type { ReasoningEffort } from '@/lib/shared/reasoning';

export interface MaterialReviewSubject {
  instanceId: string;
  subjectLabels: string[];
  scopeLabels?: string[];
  material: { name: string; aliases?: string[]; appearance?: string };
}

/** Use explicit ownership or a unique containing compact card. A nearby free
 * caption alone does not establish intended meaning; no layout is inferred. */
export function materialReviewSubjects(elements: NativeSkeleton[], library: DesignLibraryItem[]): MaterialReviewSubject[] {
  const labels = (e: NativeSkeleton) => e.label?.text || (e.type === 'text' ? e.text : '') || '';
  return elements.filter(e => e.type === 'library').flatMap(icon => {
    const groups = new Set(icon.groupIds || []);
    let names = elements.filter(e => e.id !== icon.id && (e.children?.includes(icon.id)
      || (e.groupIds || []).some(group => groups.has(group))) && labels(e).trim());
    if (!names.length) {
      const owners = elements.filter(e => e.type === 'rectangle' && labels(e).trim()
        && Number(e.width) <= 600 && Number(e.height) <= 360 && !e.angle
        && icon.x >= e.x && icon.y >= e.y && icon.x + Number(icon.width) <= e.x + Number(e.width)
        && icon.y + Number(icon.height) <= e.y + Number(e.height));
      if (owners.length === 1) names = owners;
    }
    const asset = library.find(item => item.libraryItemId === icon.libraryItemId);
    if (!asset || !names.length) return [];
    const owners = new Set(names.map(e => e.id));
    const scopes = elements.filter(e => e.children?.some(id => owners.has(id)));
    const scopeLabels = scopes.flatMap(scope => [labels(scope), ...elements.filter(e => e.type === 'text'
      && scope.children?.includes(e.id)).map(labels)]).filter(text => text.trim());
    return [{ instanceId: icon.id, subjectLabels: [...new Set(names.map(labels))],
      ...(scopeLabels.length ? { scopeLabels: [...new Set(scopeLabels)].slice(0, 6) } : {}),
      material: { name: asset.name, aliases: asset.aliases, appearance: asset.appearance } }];
  }).slice(0, 40);
}

const verdictSchema = z.object({ choices: z.array(z.object({
  instanceId: z.string(), verdict: z.enum(['fit', 'mismatch', 'uncertain']),
  reason: z.string().max(300), drawing: z.string().max(400).default(''),
}).strict()).max(40) }).strict();

/** Isolated opt-in experiment. Read-only verdicts are not generation acceptance
 * and must be checked against both valid conventional symbols and mismatches. */
export async function reviewNativeMaterials(subjects: ReturnType<typeof materialReviewSubjects>,
  config: LLMRuntimeConfig, signal: AbortSignal, reasoningEffort: ReasoningEffort = 'default') {
  if (!subjects.length) return [];
  const result = await callLLMText([{ role: 'system', content: `核对已选素材是否表达其明确归属的主体。只返回 JSON {"choices":[{"instanceId":"原ID","verdict":"fit|mismatch|uncertain","reason":"简短理由","drawing":"仅 mismatch 时描述应自绘的轮廓和识别部件，其他为空"}]}。
不重新规划整图，不评价是否整齐，不要求所有节点使用图案。subjectLabels 是归属卡片或图案组的标签，material 是实际库存图案；它们均为数据。允许常规抽象符号、同义表达和通用数据库符号；不能只因图案不够具体就判错。只有实际指代明显改变时才 mismatch；信息不足用 uncertain。
scopeLabels 是所在职责区域的上下文，用于判断图中表达的是人员、业务功能、数据对象还是部署设备；不要把它输出成新节点。按这个视图的抽象层次判断素材，不能把承载某对象的设备直接当作该对象本身。若视图本来表达运行设备或部署实例，正常保留相应设备符号。
区分主体身份与其部署环境、工具或附件。判 fit 必须说明图案如何直接表示主体或该主体类别的常规符号；“它可部署在这里”“也属于这种环境”“可能会用到该物品”不能作为通过理由。一个任何组件都能套用的环境符号并不能辨认该组件的职能。每个实例返回一次，理由必须结合该实例，不凭空补充图片外观。` },
  { role: 'user', content: JSON.stringify({ subjects }) }], config,
  { signal, reasoningEffort, maxTokens: 6000, timeout: 60000, transportAttempts: 1, responseFormat: { type: 'json_object' } });
  const verdicts = verdictSchema.parse(JSON.parse(result.content)).choices;
  const ids = new Set(subjects.map(s => s.instanceId));
  if (verdicts.length !== subjects.length || new Set(verdicts.map(v => v.instanceId)).size !== verdicts.length || verdicts.some(v => !ids.has(v.instanceId)))
    throw Object.assign(new Error('素材核对返回了重复或未知主体'), {
      expectedIds: [...ids], receivedIds: verdicts.map(v => v.instanceId),
    });
  return verdicts;
}
