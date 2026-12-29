import type { NativeSkeleton } from './protocol';
import type { SceneElement } from './design';
import type { CardSlots } from './cardContent';
import { libraryInstanceId } from '../library/catalog';
import { placeSubjectArtwork } from './subjectLayout';
import type { SubjectArtwork } from './subjectOwnership';

type Bounds = readonly number[];
type MeasureText = (element: SceneElement, width: number) => SceneElement;
type Measure = (element: SceneElement) => Bounds;
type MeasureLine = (element: SceneElement, line: string) => number;
type Card = { declaration: NativeSkeleton; frame: SceneElement; slots: CardSlots };
type Texts = { title: SceneElement; body?: SceneElement; footer?: SceneElement };
const pad = 18, gap = 10, artworkWidth = 96, artworkHeight = 72;
const ink = (value: unknown) => String(value ?? '').replace(/\s/g, '');

/** A library instance includes all its native parts, never only its invisible
 * anchor. Plain artwork keeps its actual silhouette, strokes and embedded text. */
function artworkFor(scene: SceneElement[], ids: string[], measure: Measure): SubjectArtwork | undefined {
  const roots = new Set(ids);
  const elements = scene.filter(e => roots.has(e.id) || roots.has(libraryInstanceId(e) || ''));
  const boxes = elements.filter(e => !e.isDeleted && e.opacity !== 0).map(measure)
    .filter(b => b.length === 4 && b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1]);
  if (!boxes.length) return;
  return { id: ids[0], ids: new Set(elements.map(e => e.id)),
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

/** Execute only explicitly structured content. Declared peer rows may share
 * dimensions; comparable vertical peers may share text baselines only.
 * No invented descriptions, text truncation, font shrinking or global styling. */
export function layoutCardContents(scene: SceneElement[], declarations: readonly NativeSkeleton[],
  measureText: MeasureText, measure: Measure, measureLine?: MeasureLine, preserveComposition = false): SceneElement[] {
  const byId = new Map(scene.map(e => [e.id, e]));
  const cards = new Map<string, Card>();
  const source = new Map(declarations.map(e=>[e.id,e]));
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
  const replacements = new Map<string, SceneElement>(), omitted = new Set<string>();
  for (const family of families) {
    const layout = family.cards[0].slots.layout, horizontal = layout === 'icon-left', illustrated = layout !== 'text';
    const minimumWidth = 160;
    const desired = Math.max(minimumWidth, ...family.cards.map(card => Number(card.declaration.width)));
    const available = Number(family.available) / family.cards.length;
    const width = available >= minimumWidth ? Math.min(desired, available) : desired;
    // Honor a narrow authored column before measuring text. Reserve readable
    // text first, then fit the intact illustration in the remaining space.
    // A fixed image column can split even short product names mid-word.
    // Keep the largest common artwork slot that fits the actual title glyphs.
    // On compact drawings spend the space on whole words before growing the
    // card into the next row. Keep the original type size and all artwork.
    const compact = preserveComposition && horizontal &&
      (width < 210 || family.cards.every(c => Number(c.declaration.height) < artworkHeight + 2 * pad));
    const inset = compact ? 10 : pad, artGap = compact ? 8 : 16;
    const availableText = width - 2 * inset - artGap;
    let artWidth = horizontal ? Math.min(compact ? 40 : 72, availableText - 64) : artworkWidth;
    const splitsWord = (card:Card) => {
      const title = byId.get(card.slots.title)!;
      const lines = String(measureText(title,availableText-artWidth).text).split('\n');
      const words = String(title.originalText ?? title.text).match(/[a-zA-Z0-9][a-zA-Z0-9.#+-]+/g) ?? [];
      return words.some(word=>!lines.some(line=>line.includes(word)));
    };
    if (horizontal) {
      const minimum = compact ? 24 : 36;
      while (artWidth > minimum && family.cards.some(splitsWord)) artWidth = Math.max(minimum,artWidth-8);
    }
    const artHeight = horizontal ? Math.min(artworkHeight, artWidth * artworkHeight / artworkWidth) : artworkHeight;
    const rawTextWidth = horizontal ? availableText - artWidth : width - 2 * pad;
    const textWidth = Math.max(64, rawTextWidth);
    const effectiveWidth = textWidth > rawTextWidth ? width + (textWidth - rawTextWidth) : width;
    const measured = family.cards.map(card => {
      const get = (id?: string) => id ? byId.get(id) : undefined;
      const texts: Texts = { title: wrapped(get(card.slots.title), textWidth, measureText)!,
        body: wrapped(get(card.slots.body), textWidth, measureText),
        footer: wrapped(get(card.slots.footer), textWidth, measureText) };
      // Equal origins mean the model supplied a set of marks with no
      // internal layout. Explicit offsets and compound drawings stay intact.
      const ids = card.slots.artwork;
      const first = source.get(ids[0]);
      const peers = ids.length > 1 && first?.type === 'library' && ids.every(id => {
        const part = source.get(id);
        return part?.type === 'library' && part.x === first.x && part.y === first.y;
      });
      const groups = peers ? ids.map(id=>[id]) : [ids];
      const marks = groups.map(group=>artworkFor(scene, group, measure))
        .filter((art): art is SubjectArtwork => !!art);
      return { card, texts, marks };
    });
    const titleHeight = Math.max(...measured.map(item => Number(item.texts.title.height)));
    const bodyHeight = Math.max(0, ...measured.map(item => Number(item.texts.body?.height || 0)));
    const footerHeight = Math.max(0, ...measured.map(item => Number(item.texts.footer?.height || 0)));
    const textHeight = titleHeight + (bodyHeight ? gap + bodyHeight : 0) + (footerHeight ? gap + footerHeight : 0);
    const height = compact
      ? Math.max(2 * inset + Math.max(artHeight, textHeight), ...family.cards.map(c => Number(c.declaration.height)))
      : 2 * pad + (horizontal ? Math.max(72, textHeight) : (illustrated ? artworkHeight + 14 : 0) + textHeight);
    const alignBodyLeft = horizontal || measured.some(item => Number(item.texts.body?.height || 0) > Number(item.texts.body?.fontSize || 14) * 1.8);
    for (const { card, texts, marks } of measured) {
      const x = Number(card.frame.x), y = Number(card.frame.y);
      replacements.set(card.frame.id, { ...card.frame, width: effectiveWidth, height });
      const textX = x + inset + (horizontal ? artWidth + artGap : 0);
      const titleY = y + (horizontal ? (height-textHeight)/2 : pad + (illustrated ? artworkHeight + 14 : 0));
      replacements.set(texts.title.id, { ...texts.title, x: textX, y: titleY, textAlign: horizontal ? 'left' : 'center' });
      if (texts.body) replacements.set(texts.body.id, { ...texts.body, x: textX, y: titleY + titleHeight + gap,
        textAlign: alignBodyLeft ? 'left' : 'center' });
      if (texts.footer) replacements.set(texts.footer.id, { ...texts.footer, x: textX, y: y + height - inset - footerHeight,
        textAlign: horizontal ? 'left' : 'center' });
      const optionalId = card.slots.supplementalArtwork;
      if (optionalId) {
        const art = artworkFor(scene, [optionalId], measure);
        const members = scene.filter(e => e.id === optionalId || libraryInstanceId(e) === optionalId);
        members.forEach(e=>omitted.add(e.id));
        const size = 44, optionalGap = 10, available = effectiveWidth - 2 * pad - size - optionalGap;
        // Preserve the box and font. Try the same text with a narrower
        // native line break, then require actual glyph widths and real padding.
        const fTitle = wrapped(byId.get(card.slots.title),available,measureText);
        const fBody = wrapped(card.slots.body ? byId.get(card.slots.body) : undefined,available,measureText);
        const run: SceneElement[] = [];
        if (fTitle) run.push(fTitle);
        if (fBody) run.push(fBody);
        const optionalTextGap = fBody ? 6 : 0;
        const total = run.reduce((sum,text)=>sum + Number(text.height),optionalTextGap);
        const titleLines = String(fTitle?.text ?? '').split('\n');
        const titleWords = String(texts.title.originalText ?? texts.title.text).match(/[a-zA-Z0-9][a-zA-Z0-9.#+-]+/g) ?? [];
        const fits = measureLine && !texts.footer && height >= Math.max(size,total) + 20
          && titleLines.length <= String(texts.title.text).split('\n').length
          && titleWords.every(word=>titleLines.some(line=>line.includes(word)))
          && run.every(text=>String(text.text).split('\n').every(line=>measureLine(text,line) + 4 <= available));
        if (art && fits) {
          const artW=art.right-art.x, artH=art.bottom-art.y, scale=Math.min(size/artW,size/artH);
          if(Number.isFinite(scale) && scale>0){
            for (const id of art.ids) {
              omitted.delete(id);
              replacements.set(id,placeSubjectArtwork(byId.get(id)!,art,x+pad+(size-artW*scale)/2,y+(height-artH*scale)/2,scale));
            }
            // The source text and font are unchanged; the visible text slot
            // now shares the same leading inset as authored icon-left cards.
            let yText = y + (height-total)/2;
            for(const text of run){
              replacements.set(text.id,{...text,x:x+pad+size+optionalGap,y:yText,textAlign:'left'});
              yText += Number(text.height) + optionalTextGap;
            }
          }
        }
      }
      if (!marks.length) continue;
      const slotX = horizontal ? x + inset : x + (width - artWidth) / 2;
      const slotY = horizontal ? y + (height - artHeight) / 2 : y + pad;
      const columns = Math.ceil(Math.sqrt(marks.length));
      const rows = Math.ceil(marks.length / columns);
      const cellWidth = artWidth / columns, cellHeight = artHeight / rows;
      const gutter = marks.length === 1 ? 0 : Math.min(6,cellWidth*.16,cellHeight*.16);
      marks.forEach((art,i)=>{
        const w = art.right - art.x, h = art.bottom - art.y;
        const scale = Math.min((cellWidth-gutter)/w, (cellHeight-gutter)/h);
        if (!Number.isFinite(scale)) return;
        const row = Math.floor(i/columns);
        const count = Math.min(columns,marks.length-row*columns);
        const artX = slotX + (artWidth-count*cellWidth)/2 + (i%columns)*cellWidth + (cellWidth-w*scale)/2;
        const artY = slotY + row*cellHeight + (cellHeight-h*scale)/2;
        if (Math.abs(scale-1)<1e-9 && Math.abs(artX-art.x)+Math.abs(artY-art.y)<1e-7) return;
        for (const id of art.ids) {
          replacements.set(id,placeSubjectArtwork(byId.get(id)!,art,artX,artY,scale));
        }
      });
    }
  }
  alignVerticalPeers(declarations, cards, assigned, replacements);
  return scene.filter(element=>!omitted.has(element.id)).map(element => replacements.get(element.id) ?? element);
}

/** Use a shared top inset for equal-width illustrated cards in one declared
 * boundary and one authored vertical column. Preserve direction, attached
 * arrows, icon positions, exact text, font, and the size of each card. */
function alignVerticalPeers(declarations: readonly NativeSkeleton[], cards: ReadonlyMap<string, Card>,
  rowMembers: ReadonlySet<string>, replacements: Map<string, SceneElement>) {
  const moved = new Set<string>();
  for (const group of declarations) {
    if (group.type !== 'rectangle' || group.contentSlots || group.contentRows?.length || group.angle || !group.children
      || ![group.x, group.y, group.width, group.height].every(Number.isFinite)) continue;
    const peers = group.children.flatMap(id => {
      const child = cards.get(id);
      return child ? [child] : [];
    }).sort((a, b) => Number(a.declaration.y) - Number(b.declaration.y));
    if (peers.length < 2 || peers.some(({ frame, slots }) =>
      slots.layout !== 'icon-left' || !slots.body || slots.footer || rowMembers.has(frame.id) || moved.has(frame.id))) continue;
    const { x, width } = peers[0].declaration;
    const gx = Number(group.x), gy = Number(group.y), right = gx + Number(group.width), bottom = gy + Number(group.height);
    if (peers.some(({ declaration: e }, i) => e.x !== x || e.width !== width
      || ![e.x, e.y, e.width, e.height].every(Number.isFinite)
      || Number(e.x) < gx || Number(e.y) < gy || Number(e.x) + Number(e.width) > right
      || Number(e.y) + Number(e.height) > bottom
      || i > 0 && Number(e.y) < Number(peers[i - 1].declaration.y) + Number(peers[i - 1].declaration.height))) continue;
    const rendered = peers.map(({ frame, slots }) => ({
      frame: replacements.get(frame.id)!, title: replacements.get(slots.title)!, body: replacements.get(slots.body!)!,
    }));
    const first = rendered[0];
    // A narrower or higher slot can use a different text measure. Do not
    // align those cards by pushing copy or changing spacing in the scene.
    if (rendered.some(({ frame, title, body }) => frame.x !== first.frame.x || frame.width !== first.frame.width
      || title.x !== first.title.x || body.x !== first.body.x || title.fontSize !== first.title.fontSize
      || body.fontSize !== first.body.fontSize || title.fontFamily !== first.title.fontFamily
      || body.fontFamily !== first.body.fontFamily)) continue;
    const titleHeight = Math.max(...rendered.map(({ title }) => Number(title.height)));
    const bodyHeight = Math.max(...rendered.map(({ body }) => Number(body.height)));
    const minHeight = Math.min(...rendered.map(({ frame }) => Number(frame.height)));
    const inset = (minHeight - titleHeight - gap - bodyHeight) / 2;
    if (!Number.isFinite(inset) || inset < pad) continue;
    for (const { frame, title, body } of rendered) {
      const y = Number(frame.y) + inset;
      replacements.set(title.id, { ...title, y });
      replacements.set(body.id, { ...body, y: y + titleHeight + gap });
      moved.add(frame.id);
    }
  }
}
