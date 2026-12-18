import { z } from 'zod';
import { normalizeSkeleton } from './normalizeSkeleton';

const id = z.string().min(1).max(120);
const number = z.number().finite().min(-30_000).max(30_000);
const color = z.string().min(1).max(40);
const artwork = z.object({
  type: z.enum(['rectangle', 'ellipse', 'diamond', 'line', 'text', 'library']),
  x: number.default(0), y: number.default(0), width: number.optional(), height: number.optional(),
  points: z.array(z.tuple([number, number])).min(2).max(40).optional(),
  text: z.string().max(1000).optional(), libraryItemId: id.optional(),
  strokeColor: color.optional(), backgroundColor: color.optional(),
  strokeWidth: z.number().min(.5).max(6).optional(), roughness: z.number().min(0).max(3).optional(),
  fillStyle: z.enum(['solid', 'hachure', 'cross-hatch']).optional(),
  strokeStyle: z.enum(['solid', 'dashed', 'dotted']).optional(),
  roundness: z.object({ type: z.number().int(), value: z.number().optional() }).nullable().optional(),
  angle: z.number().finite().optional(), fontSize: z.number().min(12).max(80).optional(),
}).strict().superRefine((part, context) => {
  const invalid = part.type === 'library' ? !part.libraryItemId || !part.width || !part.height
    : part.libraryItemId || (part.type === 'text' ? !part.text?.trim()
      : part.type === 'line' ? !part.points && part.width === undefined
        : !(Number(part.width) > 0 && Number(part.height) > 0));
  if (invalid || part.type !== 'line' && part.points) context.addIssue({ code: 'custom', message: '组合卡片图案的原生图元无效' });
});

export const cardContentSchema = z.object({
  title: z.string().min(1).max(240).refine(value => !!value.trim(), '组合卡片缺少名称'),
  body: z.string().max(6000).optional(), footer: z.string().max(2000).optional(),
  layout: z.enum(['icon-top', 'icon-left', 'text']).optional(),
  artwork: z.array(artwork).max(80).default([]),
  titleColor: color.optional(), textColor: color.optional(), footerColor: color.optional(),
}).strict();

export const cardSlotsSchema = z.object({
  title: id, body: id.optional(), footer: id.optional(), artwork: z.array(id).max(80),
  supplementalArtwork: id.optional(),
  layout: z.enum(['icon-top', 'icon-left', 'text']),
}).strict().superRefine((slots, context) => {
  const ids = [slots.title, slots.body, slots.footer, slots.supplementalArtwork, ...slots.artwork].filter(Boolean);
  if (new Set(ids).size !== ids.length || (slots.layout === 'text') !== !slots.artwork.length
    || slots.supplementalArtwork && slots.layout !== 'text') {
    context.addIssue({ code: 'custom', message: '组合卡片的内容角色和图案不能重复或冲突' });
  }
});
export type CardSlots = z.infer<typeof cardSlotsSchema>;

/** Expand one explicit content object into ordinary editable primitives. IDs
 * and ownership are generated together, so the model never references absent
 * title/body/footer or inner illustration parts. No business-name templates. */
export function expandCardContent(element: Record<string, unknown>): unknown[] {
  if (element.type !== 'rectangle' || typeof element.id !== 'string' || element.id.length > 60
    || ![element.x, element.y, element.width, element.height].every(value => typeof value === 'number' && Number.isFinite(value))
    || Number(element.width) <= 0 || Number(element.height) <= 0
    || element.label || element.children || element.contentLayout || element.contentSlots || element.contentRows || element.portLayout || element.angle) {
    throw new Error('cardContent 需要独立矩形；不要同时指定 label、children 或其他内部布局');
  }
  const content = cardContentSchema.parse(element.cardContent);
  const layout = content.layout ?? (content.artwork.length ? 'icon-top' : 'text');
  const prefix = element.id + '__card_', group = prefix + 'subject', artGroup = prefix + 'art';
  const groupIds = [...(Array.isArray(element.groupIds) ? element.groupIds : []), group];
  const x = Number(element.x), y = Number(element.y), width = Math.max(160, Number(element.width));
  const parts: Record<string, unknown>[] = content.artwork.map((part, i) => ({
    ...(part.type === 'library' ? {} : { strokeColor: '#334155', backgroundColor: 'transparent', strokeWidth: 1.8 }),
    ...part, id: prefix + 'art' + i, x: x + 18 + part.x, y: y + 18 + part.y,
    groupIds: [...groupIds, artGroup], ...(part.type === 'text' ? { fontFamily: 5 } : {}),
  }));
  const slots: CardSlots = { title: prefix + 'title', artwork: parts.map(part => String(part.id)), layout };
  cardSlotsSchema.parse(slots);
  const addText = (role: 'title' | 'body' | 'footer', text: string | undefined, fontSize: number, ink: string) => {
    if (!text?.trim()) return;
    const textId = prefix + role;
    slots[role] = textId;
    parts.push({ id: textId, type: 'text', x: x + 18, y: y + 18 + (role === 'title' ? 80 : role === 'body' ? 112 : 156),
      width: width - 36, text, fontSize, fontFamily: 5, strokeColor: ink, groupIds, textAlign: 'left' });
  };
  addText('title', content.title, 20, content.titleColor || '#1f2937');
  addText('body', content.body, 14, content.textColor || '#334155');
  addText('footer', content.footer, 12, content.footerColor || '#64748b');
  const { cardContent: unused, ...frame } = element; void unused;
  return [{ ...frame, width, groupIds, children: parts.map(part => part.id), contentSlots: slots },
    ...parts.map(normalizeSkeleton)];
}
