import type { NativeSkeleton } from './protocol';
import type { SceneElement } from './design';
import type { CardSlots } from './cardContent';
import { libraryInstanceId } from '../library/catalog';
import { placeSubjectArtwork } from './subjectLayout';
import type { SubjectArtwork } from './subjectOwnership';

type Bounds = readonly number[];
type MeasureText = (element: SceneElement, width: number) => SceneElement;
type Measure = (element: SceneElement) => Bounds;
type Card = { declaration: NativeSkeleton; frame: SceneElement; slots: CardSlots };
type Texts = { title: SceneElement; body?: SceneElement; footer?: SceneElement };
const pad = 18, gap = 10, artworkWidth = 96, artworkHeight = 72;
const ink = (value: unknown) => String(value ?? '').replace(/\s/g, '');

/** A library instance includes all its native parts, never only its invisible
 * anchor. Plain artwork keeps its actual silhouette, strokes and embedded text. */
function artworkFor(scene: SceneElement[], slots: CardSlots, measure: Measure): SubjectArtwork | undefined {
  const roots = new Set(slots.artwork);
  const elements = scene.filter(e => roots.has(e.id) || roots.has(libraryInstanceId(e) || ''));
  const boxes = elements.filter(e => !e.isDeleted && e.opacity !== 0).map(measure)
    .filter(b => b.length === 4 && b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1]);
  if (!boxes.length) return;
  return { id: slots.artwork[0], ids: new Set(elements.map(e => e.id)),
    x: Math.min(...boxes.map(b => b[0])), y: Math.min(...boxes.map(b => b[1])),
    right: Math.max(...boxes.map(b => b[2])), bottom: Math.max(...boxes.map(b => b[3])) } as SubjectArtwork;
}

function wrapped(element: SceneElement | undefined, width: number, measure: MeasureText) {
  if (!element) return;
  const next = measure(element, width);
  if (!Number.isFinite(Number(next.height)) || Number(next.height) <= 0
    || ink(next.text) !== ink(element.originalText ?? element.text)) {
    throw new Error('组合卡片文字测量未保留完整内容');
  }
  return { ...element, text: next.text, width, height: next.height, autoResize: false };
}

/** Execute only explicitly structured content. Width/height and field baselines
 * are shared only by cards in the SAME declared peer row. No inferred families,
 * invented descriptions, text truncation, font shrinking or scene-wide styling. */
export function layoutCardContents(scene: SceneElement[], declarations: readonly NativeSkeleton[],
  measureText: MeasureText, measure: Measure): SceneElement[] {
  const byId = new Map(scene.map(e => [e.id, e]));
  const cards = new Map<string, Card>();
  for (const declaration of declarations) {
    const frame = byId.get(declaration.id), slots = declaration.contentSlots;
    if (slots && frame && !frame.angle && [slots.title, slots.body, slots.footer, ...slots.artwork]
      .filter(Boolean).every(id => byId.has(id!))) cards.set(frame.id, { declaration, frame, slots });
  }
  if (!cards.size) return scene;
  const families: { cards: Card[]; available?: number }[] = [], assigned = new Set<string>();
  for (const scope of declarations.filter(d => d.contentRows)) {
    for (const row of scope.contentRows!) {
      if (row.length < 2 || row.some(id => !cards.has(id) || assigned.has(id))) continue;
      const members = row.map(id => cards.get(id)!);
      if (new Set(members.map(card => card.slots.layout)).size !== 1) continue;
      families.push({ cards: members, available: Number(byId.get(scope.id)?.width) - 40 - (row.length - 1) * 32 });
      row.forEach(id => assigned.add(id));
    }
  }
  cards.forEach(card => { if (!assigned.has(card.frame.id)) families.push({ cards: [card] }); });
  const replacements = new Map<string, SceneElement>();
  for (const family of families) {
    const layout = family.cards[0].slots.layout, horizontal = layout === 'icon-left', illustrated = layout !== 'text';
    const minimumWidth = 160;
    const desired = Math.max(minimumWidth, ...family.cards.map(card => Number(card.declaration.width)));
    const available = Number(family.available) / family.cards.length;
    const width = available >= minimumWidth ? Math.min(desired, available) : desired;
    // Honor a narrow authored column before measuring text. Reserve readable
    // text first, then fit the intact illustration in the remaining space.
    const artWidth = horizontal ? Math.min(artworkWidth, width - 2 * pad - 16 - 64) : artworkWidth;
    const artHeight = horizontal ? Math.min(artworkHeight, artWidth * artworkHeight / artworkWidth) : artworkHeight;
    const textWidth = width - 2 * pad - (horizontal ? artWidth + 16 : 0);
    if (textWidth < 48) throw new Error('组合卡片过窄，无法保留可读文字');
    const measured = family.cards.map(card => {
      const get = (id?: string) => id ? byId.get(id) : undefined;
      const texts: Texts = { title: wrapped(get(card.slots.title), textWidth, measureText)!,
        body: wrapped(get(card.slots.body), textWidth, measureText),
        footer: wrapped(get(card.slots.footer), textWidth, measureText) };
      return { card, texts, art: artworkFor(scene, card.slots, measure) };
    });
    const titleHeight = Math.max(...measured.map(item => Number(item.texts.title.height)));
    const bodyHeight = Math.max(0, ...measured.map(item => Number(item.texts.body?.height || 0)));
    const footerHeight = Math.max(0, ...measured.map(item => Number(item.texts.footer?.height || 0)));
    const textHeight = titleHeight + (bodyHeight ? gap + bodyHeight : 0) + (footerHeight ? gap + footerHeight : 0);
    const height = 2 * pad + (horizontal ? Math.max(artHeight, textHeight)
      : (illustrated ? artworkHeight + 14 : 0) + textHeight);
    const alignBodyLeft = horizontal || measured.some(item => Number(item.texts.body?.height || 0) > Number(item.texts.body?.fontSize || 14) * 1.8);
    for (const { card, texts, art } of measured) {
      const x = Number(card.frame.x), y = Number(card.frame.y);
      replacements.set(card.frame.id, { ...card.frame, width, height });
      const textX = x + pad + (horizontal ? artWidth + 16 : 0);
      const titleY = y + pad + (illustrated && !horizontal ? artworkHeight + 14 : 0);
      replacements.set(texts.title.id, { ...texts.title, x: textX, y: titleY, textAlign: horizontal ? 'left' : 'center' });
      if (texts.body) replacements.set(texts.body.id, { ...texts.body, x: textX, y: titleY + titleHeight + gap,
        textAlign: alignBodyLeft ? 'left' : 'center' });
      if (texts.footer) replacements.set(texts.footer.id, { ...texts.footer, x: textX, y: y + height - pad - footerHeight,
        textAlign: horizontal ? 'left' : 'center' });
      if (!art) continue;
      const scale = Math.min(artWidth / (art.right - art.x), artHeight / (art.bottom - art.y));
      if (!Number.isFinite(scale)) continue;
      const slotX = horizontal ? x + pad : x + (width - artWidth) / 2;
      const slotY = horizontal ? y + (height - artHeight) / 2 : y + pad;
      const artX = slotX + (artWidth - (art.right - art.x) * scale) / 2;
      const artY = slotY + (artHeight - (art.bottom - art.y) * scale) / 2;
      if (Math.abs(scale - 1) < 1e-9 && Math.abs(artX - art.x) + Math.abs(artY - art.y) < 1e-7) continue;
      for (const element of scene.filter(e => art.ids.has(e.id))) {
        replacements.set(element.id, placeSubjectArtwork(element, art, artX, artY, scale));
      }
    }
  }
  return scene.map(element => replacements.get(element.id) ?? element);
}
