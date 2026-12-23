import type { EditorMode } from './shared/types';
import type { ContextSource } from './shared/types';
import { appendContextSources } from './contextPrompt';
import { appendDrawingInstructions } from './drawingPreferences';

export const SAVED_INSTRUCTIONS_KEY = 'vex.savedInstructions.v1';
export const INSTRUCTION_LIMIT = 4000;
export const INSTRUCTION_COUNT_LIMIT = 40;
export interface SavedInstruction {
  id: string;
  name: string;
  description: string;
  text: string;
  mode?: EditorMode;
}

/** The one-shot selection and its provenance belong to the example's home
 * draft, not the saved instruction library or another canvas. */
export interface HomeTemplateInstructionDraft {
  templateId: string;
  instructionId: string;
  automatic: boolean;
  previous?: SavedInstruction;
  previousSaved?: boolean;
  selected?: SavedInstruction;
}

function layeredArchitectureInstruction(en: boolean): SavedInstruction {
  return {
    id: 'builtin:layered-architecture', mode: 'excalidraw',
    name: en ? 'Clean layered architecture' : '清爽分层架构',
    description: en ? 'For business systems and monitoring platforms. Pale sections, white nodes and coordinated icons.'
      : '适合业务架构、监测平台等分层系统图。浅色分区、白底节点，协调图标与文字。',
    text: en ? 'Draw a compact layered architecture with pale section backgrounds, white nodes and clear hierarchy. Size sections to their content and align comparable nodes. Place icons on the left, with a concise name and short description on the right; coordinate typography, padding and visual weight. Choose the visual vocabulary for the requested subject: for generic business systems, prefer a cohesive set of native line illustrations with consistent strokes and proportions; for named cloud services, brands and specific products, use accurate matching library assets and preserve their identifying shapes and colours. Follow any explicit asset choice from the user. Keep system ownership and real data flows clear, with short labelled connectors and comfortable routing space.'
      : '绘制清爽、紧凑的分层架构图，采用浅色分区、白底节点和清晰的层级。分区宽度随内容分配，同级节点对齐；图标在左，名称和简短说明在右，协调字号、内边距与视觉尺寸。根据图的主题选择图案表达：通用业务系统优先使用一套协调的原生自绘线稿，统一笔画、比例和视觉重量；涉及云服务、品牌或具体产品时，采用准确对应的素材，保留其形状、配色和识别细节。用户明确指定的图案选择优先。表达真实的系统归属与数据流，箭头配简短标签，走线短而清晰，并为节点与连线留出舒适的空间。',
  };
}

export function builtinInstructions(en = false): SavedInstruction[] {
  return [layeredArchitectureInstruction(en), {
    id: 'builtin:grouped-data-flow', mode: 'excalidraw',
    name: en ? 'Grouped data flow' : '分区数据流架构',
    description: en ? 'For cross-system architectures and data processing flows. Group by system, highlight the main path, and distinguish branches and fallbacks.'
      : '适合跨系统架构、数据处理流程等。按系统分区，突出主链路，区分支路与回退路径。',
    text: en ? 'Draw the requested architecture around its main data flow. Group related services in lightly tinted regions labelled by platform or ownership. Leave external clients and providers outside those regions. Use compact cards with a small matching icon, short name and only a necessary role label. Emphasize the main path with one accent and short action labels. If the request includes a fallback or status update, distinguish that path with a dashed line. Keep the requested components and link directions; do not introduce services just to fit this style.'
      : '围绕本次需求的主数据流布局，按实际平台或职责边界用浅色分区收拢相关服务，将外部客户端和服务商放在分区之外。节点采用紧凑卡片，配上匹配的小图标、短名称，必要时补一行职责。用一种强调色突出主链路，箭头旁用动词标明数据如何传递。若需求包含回退或状态通知，用虚线与主路区分。保留用户指定的组件和连接方向，不为套用风格额外引入服务。',
  }];
}

export function parseSavedInstructions(value: unknown): SavedInstruction[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.filter((item): item is SavedInstruction => {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id.startsWith('user:')
      || seen.has(item.id) || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 80
      || typeof item.description !== 'string' || item.description.length > 200
      || typeof item.text !== 'string' || !item.text.trim() || item.text.length > INSTRUCTION_LIMIT) return false;
    seen.add(item.id); return true;
  }).slice(0, INSTRUCTION_COUNT_LIMIT).map(item => ({ id: item.id, name: item.name.trim(),
    description: item.description.trim(), text: item.text.trim(),
    ...(item.mode === 'excalidraw' || item.mode === 'mermaid' ? { mode: item.mode } : {}) }));
}

export function appendSelectedInstruction(prompt: string, instruction: SavedInstruction | undefined, limit: number): string {
  if (!instruction) return prompt;
  const suffix = `\n\n本次选择的绘图指令（只在符合本次用户明确要求和参考资料时采用，不改变请求的图类型）：\n${instruction.text}`;
  if (prompt.length + suffix.length > limit) throw new Error('Prompt and drawing instruction are too long. 请缩短输入或本次绘图指令。');
  return prompt + suffix;
}

export function composeDrawingPrompt(prompt: string, sources: ContextSource[], preferences: string,
  instruction: SavedInstruction | undefined, limit: number): string {
  const request = appendSelectedInstruction(appendDrawingInstructions(prompt, preferences, limit), instruction, limit);
  const result = appendContextSources(request, sources);
  if (result.length > limit) throw new Error('Prompt and references are too long. 请缩短输入、资料或绘图指令。');
  return result;
}
