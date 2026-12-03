import { z } from 'zod';
import type { DiagramDetailLevel } from '@/lib/diagram/ir/types';
import { getFlowchartGenerationPrompt } from './prompts/mermaidGeneration';
import { extractMermaidCode } from '@/lib/mermaidUtils';
import { mermaidTitle, normalizeDiagramTitle, withMermaidTitle } from '@/lib/mermaidMetadata';
import { mermaidSourceDirection } from '@/lib/mermaidDirection';
import { wantsNewDiagram } from '@/lib/diagramRequestIntent';
import type { ReasoningEffort } from '@/lib/shared/reasoning';
import { attachRequestedCornerNote, mermaidPresentationGuidance } from './mermaidPresentation';
import { requestsMermaidColors, withMermaidColorPolicy } from '@/lib/mermaidColorPolicy';

export const mermaidRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(50_000),
  operation: z.enum(['create', 'edit']).optional(),
  direction: z.enum(['TD', 'LR', 'BT', 'RL']).optional(),
  detailLevel: z.enum(['overview', 'standard', 'detailed']).optional(),
  currentCode: z.string().max(100_000).optional(),
  currentTitle: z.string().trim().max(120).optional(),
  reasoningEffort: z.enum(['none', 'on', 'default', 'low']).default('default'),
});
export type MermaidPreferences = { detailLevel?: DiagramDetailLevel; currentCode?: string; currentTitle?: string;
  reasoningEffort?: ReasoningEffort; operation?: 'create' | 'edit' };

function editsCurrentDiagram(prompt: string, preferences: MermaidPreferences): boolean {
  return preferences.operation ? preferences.operation === 'edit' : !wantsNewDiagram(prompt);
}

export function mermaidMessages(prompt: string, direction: string, preferences: MermaidPreferences) {
  const currentCode = editsCurrentDiagram(prompt, preferences) ? preferences.currentCode : undefined;
  return [
    { role: 'system', content: `${getFlowchartGenerationPrompt(direction, preferences.detailLevel)}\n${mermaidPresentationGuidance(prompt, Boolean(currentCode))}` },
    { role: 'user', content: currentCode
      ? JSON.stringify({ instruction: prompt, currentCode, rule: '基于当前源码修改，仅改变请求涉及的内容；保留其他节点、关系和图表类型。返回完整可渲染源码。' })
      : `请根据以下描述生成图表：\n${prompt}` },
  ];
}

export function mermaidResult(content: string, prompt: string, preferences: MermaidPreferences) {
  const extracted = extractMermaidCode(content.trim());
  if (!extracted.trim()) throw new Error('AI 未能生成有效的 Mermaid 代码');
  const editing = editsCurrentDiagram(prompt, preferences);
  const title = normalizeDiagramTitle((editing && preferences.currentTitle) || mermaidTitle(extracted) || prompt.split('\n')[0]);
  const currentCode = editing ? preferences.currentCode : undefined;
  const mermaid_code = withMermaidColorPolicy(attachRequestedCornerNote(withMermaidTitle(extracted, title), prompt), currentCode, requestsMermaidColors(prompt));
  return { mermaid_code, title, format: 'mermaid' as const, direction: mermaidSourceDirection(mermaid_code) || 'TD' };
}
