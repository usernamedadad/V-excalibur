import { z } from "zod";
import { connectionSchema } from './connection';
import { cardSlotsSchema } from './cardContent';
import {motionEffectsSchema} from '@/lib/svgMotion/spec';

const id = z.string().min(1).max(120);
const coordinate = z.number().finite().min(-30_000).max(30_000);
const point = z.tuple([coordinate, coordinate]);
// Allow display typography and illustrative glyphs; keep a bounded transport range.
// Valid small fonts remain a local readability correction rather than a scene rejection.
const fontSize = z.number().finite().positive().max(512);
const label = z.object({ text: z.string().max(6000), fontSize: fontSize.optional(),
  strokeColor: z.string().max(40).optional(),
  fontFamily: z.union([z.literal(5), z.literal(7)]).optional(), verticalAlign: z.enum(["top", "middle", "bottom"]).optional(),
  textAlign: z.enum(["left", "center", "right"]).optional() }).strict();

// A small transport envelope around official Skeletons, not a semantic document.
const skeleton = z.object({
  id, type: z.enum(["rectangle", "ellipse", "diamond", "text", "arrow", "line", "frame", "library"]),
  emphasis: z.enum(["focus", "peer", "support", "boundary", "exception"]).optional(),
  libraryItemId: id.optional(),
  x: coordinate, y: coordinate,
  width: coordinate.optional(), height: coordinate.optional(),
  text: z.string().max(12_000).optional(), label: label.optional(),
  fontSize: fontSize.optional(), fontFamily: z.union([z.literal(5), z.literal(7)]).optional(),
  textAlign: z.enum(["left", "center", "right"]).optional(),
  verticalAlign: z.enum(["top", "middle", "bottom"]).optional(),
  strokeColor: z.string().max(40).optional(), backgroundColor: z.string().max(40).optional(),
  fillStyle: z.enum(["solid", "hachure", "cross-hatch"]).optional(),
  strokeWidth: z.number().min(0.5).max(6).optional(),
  strokeStyle: z.enum(["solid", "dashed", "dotted"]).optional(),
  roughness: z.number().min(0).max(3).optional(), opacity: z.number().min(0).max(100).optional(),
  angle: z.number().finite().optional(), roundness: z.object({ type: z.number().int(), value: z.number().optional() }).nullable().optional(),
  groupIds: z.array(id).max(20).optional(), frameId: id.nullable().optional(),
  artworkBounds: z.object({width:z.number().positive().max(2000),height:z.number().positive().max(2000)}).strict().optional(),
  name: z.string().max(160).optional(), children: z.array(id).max(500).optional(),
  portLayout: z.enum(['row', 'column']).optional(),
  contentRows: z.array(z.array(id).min(1).max(24)).min(1).max(12).optional(),
  contentLayout: z.enum(['icon-left', 'icon-top']).optional(),
  contentSlots: cardSlotsSchema.optional(),
  motion: motionEffectsSchema.nullable().optional(),
  points: z.array(point).min(2).max(40).optional(),
  start: z.object({ id }).strict().nullable().optional(), end: z.object({ id }).strict().nullable().optional(),
  startArrowhead: z.enum(["arrow", "triangle", "dot", "bar"]).nullable().optional(),
  endArrowhead: z.enum(["arrow", "triangle", "dot", "bar"]).nullable().optional(),
  connection: z.never().optional(),
}).strict();
const explicitSkeleton = skeleton.superRefine((element, context) => {
  const fail = (message: string) => context.addIssue({ code: "custom", message });
  if (element.type === "library" && (!element.libraryItemId || element.id.length > 80 || element.label)) fail("素材引用、ID 或标签无效");
  if (element.type === "text" && !element.text?.trim()) fail("文字元素缺少内容");
  if (!["text", "line", "arrow"].includes(element.type)
    && (!(Number(element.width) > 0) || !(Number(element.height) > 0))) fail("形状尺寸必须为正数");
  if (["arrow", "line"].includes(element.type) && !element.points && element.width === undefined) fail("连线缺少路径");
  if (!['arrow', 'line'].includes(element.type) && (element.start || element.end || element.points)) fail("只有连线可以指定端点");
  if (element.type === "frame" && !element.children) fail("区域框缺少 children");
  if (element.contentLayout) {
    if (element.type !== 'rectangle' || !element.label || !element.children?.length) {
      fail('contentLayout 需要 type:rectangle、label 和非空 children；素材本身不要设置 contentLayout');
    }
    if (element.contentRows || element.portLayout) {
      fail('contentLayout 不能与 contentRows/portLayout 同用；共享条保留 portLayout，图案和文字用 children/groupIds 归属并留出空间');
    }
  }
  if (element.contentSlots) {
    const slots = element.contentSlots, refs = [slots.title, slots.body, slots.footer, slots.supplementalArtwork, ...slots.artwork].filter(Boolean);
    if (element.type !== 'rectangle' || element.label || element.contentLayout || element.contentRows || element.portLayout || element.angle
      || refs.some(id => !element.children?.includes(id!))) fail('组合内容需要唯一归属的独立矩形卡片');
  }
  if (element.contentRows) {
    const items = element.contentRows.flat();
    if (element.type !== 'rectangle' || !element.children || element.portLayout
      || items.includes(element.id) || new Set(items).size !== items.length
      || items.some(id => !element.children!.includes(id))) fail('区域内部行必须是 children 中互不重复的主体 ID');
  }
});

// Declarative arrows have no authored geometry. Zero origins are transport
// defaults only; accepting them makes repeated server/client validation stable.
const connectedSkeleton = skeleton.extend({
  type: z.literal('arrow'), x: z.literal(0).default(0), y: z.literal(0).default(0),
  connection: connectionSchema,
}).strict().superRefine((element, context) => {
  const invalid = element.points || element.width !== undefined || element.height !== undefined
    || element.start !== undefined || element.end !== undefined || element.angle || element.roundness
    || element.libraryItemId || element.text || element.children || element.contentRows || element.contentLayout || element.contentSlots;
  if (invalid) context.addIssue({ code: 'custom', message: '声明式连线不能同时指定几何路径或其他元素结构' });
  if (element.connection.start.id === element.connection.end.id) {
    context.addIssue({ code: 'custom', message: '声明式连线不支持自身连接' });
  }
});
export const artworkSkeletonSchema = z.union([explicitSkeleton, connectedSkeleton]);
export const skeletonSchema = artworkSkeletonSchema.transform(element=>{
  // Resolve intent once on the wire. SDK, replay and subsequent edits see
  // ordinary editable colors. Explicit overrides always win.
  if (element.emphasis) {
    const { emphasis, ...shape } = element;
    element = shape;
    const [ink, paper, weight] = {
      focus: ['#2456c4', '#e1ecff', 2.6],
      peer: ['#384c65', '#ffffff', 1.7],
      support: ['#697e94', '#f5f8fc', 1.25],
      boundary: ['#b2c1d3', '#f7f9fd', 1],
      exception: ['#b84b15', '#fff2de', 2],
    }[emphasis] as [string,string,number];
    const box = ['rectangle','ellipse','diamond'].includes(shape.type);
    if (box || shape.type === 'arrow' || shape.type === 'line' || shape.type === 'text') {
      element = {
        strokeColor: ink, strokeWidth: weight, roughness: 0.4,
        ...(box ? { backgroundColor: paper, fillStyle: 'solid' as const } : {}),
        ...shape,
        ...(shape.label ? { label: { strokeColor: emphasis === 'focus' ? '#123b88' : '#20334c', ...shape.label } } : {}),
      };
    }
  }
  const local=element.groupIds?.some(group=>{
    const match=group.match(/^nc-subject-([a-z][a-z0-9-]{0,47})$/);
    return match&&element.id.startsWith(`art-${match[1]}-`);
  });
  // Compound artwork is fitted as one object. Clamping one internal font before
  // fitting enlarges its bounds and can shrink the whole icon unintentionally.
  if(local)return element;
  return {...element,...(element.fontSize!==undefined?{fontSize:Math.max(12,element.fontSize)}:{}),
    ...(element.label?.fontSize!==undefined?{label:{...element.label,fontSize:Math.max(12,element.label.fontSize)}}:{})};
});

export const recordSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("action"), action: z.enum(["create", "replace", "edit"]) }).strict(),
  z.object({ type: z.literal("note"), text: z.string().min(1).max(1200) }).strict(),
  z.object({ type: z.literal("upsert"), elements: z.array(skeletonSchema).min(1).max(200) }).strict(),
  z.object({ type: z.literal("remove"), ids: z.array(id).min(1).max(200) }).strict(),
  z.object({ type: z.literal("finish"), title: z.string().min(1).max(120) }).strict(),
]);
export type NativeSkeleton = z.infer<typeof skeletonSchema>;
export type NativeRecord = z.infer<typeof recordSchema>;
export interface NativeTiming { requestedAt: number; firstTokenAt?: number; firstPreviewAt?: number; previewFrames?:number; completedAt?: number }
export interface NativeGenerationContext {
  pipeline:'native-scene-v2';model:string;systemPromptChars:number;
  libraryItems:Array<{id:string;name:string}>;initialLibraryIds:string[];
}
export type NativeEvent =
  | import('../../shared/libraryActivity').LibraryToolEvent
  | {type:"composition";plan:import("../composition/plan").CompositionPlan}
  | { type: "started"; runId: string; requestedAt: number }
  | { type:'context';context:NativeGenerationContext }
  | { type:'title';title:string }
  | { type: "first-token"; at: number }
  | { type: "note-delta"; text: string }
  | { type: "reasoning-delta"; text: string }
  | { type: "source-delta"; text: string }
  | { type: 'generation-reset'; reason: 'format' | 'requirements' | 'presentation' | 'transport'; attempt: 1;diagnostic?:import('./failure').NativeFailure }
  | { type: 'validation-status'; stage: 'content' | 'presentation' | 'expression'; state?: 'ready' | 'fallback' }
  | { type: 'repair-preview'; records: NativeRecord[] }
  | { type: "record"; record: NativeRecord }
  | { type: "reply"; text: string }
  | { type: "complete"; title: string; timing: NativeTiming; warnings?: string[]; diagnostics?:Array<{subject?:string;message:string}>; presentation?: { aggregated: number; omitted: number; simplified?: number } }
  | { type: "error"; message: string; status?: number; termination?:'provider_eof'|'provider_read'; diagnostic?:import('./failure').NativeFailure };
