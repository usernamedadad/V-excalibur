import { accents, family, profiles, rgb, transparent, type SceneStyle } from './profiles';
import { bumpVersion, DECORATION_KEY, decorationOwner, GROUP_PREFIX, isStyleDecoration, pickStyle,
  sameElement, SHADOW_PREFIX, STYLE_KEY, styleMetadata, unstyleElements, type StyleElement } from './metadata';
import { isStyleableLibraryTemplatePart, protectedStyleIds } from './protection';
import { modernLineColor, modernShape, modernTextColor, modernTypography } from './modern';
import { cardTone, hasHardShadow, needsShadow, printLineColor, printShape, popTextColor, popTypography, shadowOffset } from './pop';
import { artworkWell, popDecoration, titleAccent } from './popDecorations';
import { paintTemplatePart } from './template';
export { protectedStyleIds } from './protection';

const shapes = new Set(['rectangle', 'diamond', 'ellipse']);
const area = (e: StyleElement) => e.width * e.height;
const contains = (outer: StyleElement, inner: StyleElement, margin = 3) =>
  inner.x >= outer.x - margin && inner.y >= outer.y - margin
  && inner.x + inner.width <= outer.x + outer.width + margin && inner.y + inner.height <= outer.y + outer.height + margin;

export function applySceneStyle(elements: readonly StyleElement[], style: SceneStyle, originalPaper?: string): StyleElement[] {
  const previous = new Map(elements.map(e => [e.id, e]));
  const base = unstyleElements(elements), profile = profiles[style];
  const protectedIds = protectedStyleIds(elements.filter(e => !isStyleDecoration(e)));
  const print = style === 'comic' || style === 'pop';
  const bodies = base.filter(e => !e.isDeleted && shapes.has(e.type) && !protectedIds.has(e.id));
  const kinds = new Map(bodies.map(e => {
    const children = bodies.filter(child => child.id !== e.id && area(child) < area(e) && contains(e, child));
    const hidden = transparent(e.strokeColor) && transparent(e.backgroundColor);
    // A coloured, borderless lane is still a structural region, not the paper.
    const paper = !transparent(e.backgroundColor) && rgb(e.backgroundColor).every(channel => channel > 245);
    const singleLane = children.length === 1 && !e.boundElements?.some((b:{type:string})=>b.type==='text')
      && family(e.backgroundColor,5)!=='neutral' && Math.min(...rgb(e.backgroundColor))>=200
      && e.width>=children[0].width*1.8 && children[0].height>=e.height*.4 && area(children[0])>=area(e)*.12;
    return [e.id, hidden ? 'hidden' : transparent(e.strokeColor) && paper && children.length >= 3 ? 'background' : children.length >= 2 || singleLane ? 'region' : 'card'];
  }));
  const insetCards = new Set(bodies.filter(e => kinds.get(e.id) === 'card' && bodies.some(parent => parent.id !== e.id
    && kinds.get(parent.id) === 'card' && area(parent) > area(e) && contains(parent, e, 0))).map(e => e.id));
  const styled = new Map<string, StyleElement>();
  const wells = new Map(style === 'pop' ? bodies.filter(e => kinds.get(e.id) === 'card' && !insetCards.has(e.id)
    && !transparent(e.backgroundColor) && !transparent(e.strokeColor))
    .map(e => [e.id, artworkWell(e, base, protectedIds)] as const) : []);
  const headline = style === 'pop' ? base.filter(e => e.type === 'text' && !e.isDeleted && !protectedIds.has(e.id)
    && !e.containerId && !transparent(e.strokeColor) && Number(e.fontSize) >= 32 && !bodies.some(b => kinds.get(b.id) === 'card' && contains(b, e)))
    .sort((a, b) => a.y - b.y || b.fontSize - a.fontSize)[0]?.id : undefined;
  if (style !== 'original') bodies.forEach(e => {
    const kind = kinds.get(e.id);
    if (kind === 'hidden') return;
    const artwork = (print || style === 'modern') && base.some(child => child.id !== e.id && !child.isDeleted
      && protectedIds.has(child.id) && contains(e, child, 0));
    if (print) {
      const inset = insetCards.has(e.id);
      let key: ReturnType<typeof cardTone> = cardTone(e, kind === 'region');
      if (kind === 'card' && key === 'neutral' && !inset && rgb(e.backgroundColor).every(c => c >= 248)) {
        const parent = bodies.filter(b => kinds.get(b.id) === 'region' && contains(b, e)).sort((a, b) => area(a) - area(b))[0];
        if (parent) key = cardTone(parent, true);
      }
      styled.set(e.id, { ...e, fillStyle: 'solid', ...printShape(e, style, kind, key, inset, artwork, !!wells.get(e.id)) });
      return;
    }
    const fillFamily = family(transparent(e.backgroundColor) || Math.min(...rgb(e.backgroundColor)) > 245 ? e.strokeColor : e.backgroundColor,
      style === 'modern' && kind === 'region' ? 5 : 25);
    const key = style === 'modern' && fillFamily === 'neutral' && !transparent(e.strokeColor) ? family(e.strokeColor) : fillFamily;
    let fill = transparent(e.backgroundColor) ? 'transparent' : e.backgroundColor;
    let stroke = transparent(e.strokeColor) ? 'transparent' : profile.ink;
    if (style === 'clean') {
      if (!transparent(fill)) fill = '#ffffff';
      stroke = transparent(e.strokeColor) ? 'transparent' : ['red', 'green'].includes(key) ? accents[key] : '#486783';
      if (kind === 'region') { fill = '#f5f7fa'; stroke = '#9aa9ba'; }
    }
    if (style === 'sketch') fill = transparent(e.backgroundColor) ? 'transparent' : kind === 'region' ? '#f7f4ec' : '#ddd6c8';
    if (kind === 'background') { fill = profile.paper; stroke = 'transparent'; }
    styled.set(e.id, { ...e, backgroundColor: fill, strokeColor: stroke, strokeWidth: kind === 'background' ? e.strokeWidth : profile.width,
      fillStyle: style === 'sketch' && kind === 'card' && !transparent(fill) ? 'hachure' : 'solid', roughness: profile.roughness,
      ...(style === 'modern' ? modernShape(e, kind, key, artwork) : {}) });
  });
  const output: StyleElement[] = [];
  for (const source of base) {
    const old = previous.get(source.id)!;
    const template = isStyleableLibraryTemplatePart(source);
    if (source.isDeleted || (protectedIds.has(source.id) && !template) || kinds.get(source.id) === 'hidden') {
      output.push(protectedIds.has(source.id) && styleMetadata(old) ? commitElement(source, old) : old);
      continue;
    }
    let e = styled.get(source.id) || { ...source };
    const supported = shapes.has(e.type) || ['line', 'arrow', 'text'].includes(e.type);
    if (style !== 'original' && supported) {
      e = template ? paintTemplatePart(source, style) : paintDetails(e, source, bodies, styled, style);
      e.customData = { ...e.customData, [STYLE_KEY]: { version: 1, style, base: pickStyle(source), applied: pickStyle(e),
        paper: originalPaper || styleMetadata(old)?.paper || '#ffffff' } };
    }
    if (print && kinds.get(e.id) === 'card' && !insetCards.has(e.id) && needsShadow(e)) {
      const shadowId = `${SHADOW_PREFIX}${e.id}`, existing = previous.get(shadowId);
      if (!existing || isStyleDecoration(existing)) {
        const group = `${GROUP_PREFIX}${e.id}`;
        e = { ...e, groupIds: [group, ...(e.groupIds || [])] };
        const offset = shadowOffset(style);
        const shadow: StyleElement = { ...e, id: shadowId, index: existing?.index ?? null, x: e.x + offset.x, y: e.y + offset.y,
          strokeColor: profile.ink, backgroundColor: profile.ink, opacity: 100, strokeWidth: 1, strokeStyle: 'solid',
          roughness: style === 'pop' ? .5 : 1.3, fillStyle: 'solid', boundElements: null, link: null,
          frameId: e.frameId, isDeleted: false,
          customData: { [DECORATION_KEY]: { version: 1, ownerId: e.id } } };
        output.push(commitElement(shadow, existing));
      }
    }
    if (style === 'pop' && e.id === headline) {
      output.push(commitElement(popDecoration(e, 'title-accent', titleAccent(e)), previous.get(`vex-style-title-accent-${e.id}`)));
    }
    output.push(commitElement(e, old));
    const well = style === 'pop' && wells.get(e.id);
    if (well) output.push(commitElement(popDecoration(e, 'artwell', well, well.artIds), previous.get(`vex-style-artwell-${e.id}`)));
  }
  const emitted = new Set(output.map(e => e.id));
  elements.filter(isStyleDecoration).forEach(e => {
    if (!emitted.has(e.id)) output.push(e.isDeleted ? e : bumpVersion({ ...e, isDeleted: true }));
  });
  return output;
}

function commitElement(next: StyleElement, previous?: StyleElement) {
  const candidate = previous ? { ...next, version: previous.version, versionNonce: previous.versionNonce, updated: previous.updated } : next;
  return previous && sameElement(previous, candidate) ? previous : bumpVersion(candidate);
}

function paintDetails(element: StyleElement, source: StyleElement, bodies: StyleElement[], styled: Map<string, StyleElement>, style: Exclude<SceneStyle, 'original'>) {
  const e = { ...element }, profile = profiles[style];
  if (transparent(source.strokeColor)) return e;
  if (e.type === 'arrow' || e.type === 'line') {
    const key = family(e.strokeColor);
    e.strokeWidth = profile.width; e.roughness = Math.min(profile.roughness, 1.2);
    e.strokeColor = ['red', 'green'].includes(key) ? accents[key] : profile.ink;
    if (style === 'modern') e.strokeColor = modernLineColor(source.strokeColor);
    if (style === 'pop' || style === 'comic') e.strokeColor = printLineColor(style, source.strokeColor);
    if (style === 'pop') e.strokeWidth = 2;
  }
  if (e.type === 'text') {
    const parent = styled.get(e.containerId) ?? bodies.filter(b => contains(b, e, 4) && !transparent(styled.get(b.id)?.backgroundColor))
      .sort((a, b) => area(a) - area(b))[0];
    const fill = styled.get(parent?.id)?.backgroundColor, [r, g, b] = rgb(fill);
    const onDark = style === 'comic' && !transparent(fill) && r * .2126 + g * .7152 + b * .0722 < 140;
    e.strokeColor = onDark ? '#fffaf0' : style === 'clean'
      ? family(source.strokeColor) === 'neutral' ? profile.ink : accents[family(source.strokeColor)] : profile.ink;
    if (style === 'modern') {
      e.strokeColor = modernTextColor(fill);
      Object.assign(e, modernTypography(e));
    }
    if (style === 'pop') {
      e.strokeColor = popTextColor(fill);
      Object.assign(e, popTypography(e));
    }
  }
  return e;
}

/** Decorations follow their owner, never become graph nodes or arrow targets. */
export function reconcileStyleDecorations(elements: readonly StyleElement[]): StyleElement[] {
  const primary = redirectDecorationBindings(elements);
  const owners = new Map(primary.map(e => [e.id, e]));
  return primary.map(e => {
    const id = decorationOwner(e);
    if (!id) return e;
    const owner = owners.get(id);
    const data = e.customData[DECORATION_KEY];
    if (owner && data.kind) {
      if (styleMetadata(owner)?.style !== 'pop') return e.isDeleted ? e : bumpVersion({ ...e, isDeleted: true });
      if (e.isDeleted && !data.hiddenWithOwner) return e;
      const geometry = data.kind === 'title-accent' ? titleAccent(owner)
        : artworkWell(owner, primary.filter(part => data.artIds.includes(part.id)), new Set<string>(data.artIds));
      if (owner.isDeleted || !geometry) return e.isDeleted ? e : bumpVersion({ ...e, isDeleted: true,
        customData: { [DECORATION_KEY]: { ...data, hiddenWithOwner: true } } });
      const metadata = { ...data }; delete metadata.hiddenWithOwner;
      return commitElement({ ...e, x: geometry.x, y: geometry.y, width: geometry.width, height: geometry.height,
        isDeleted: false, groupIds: owner.groupIds, frameId: owner.frameId, customData: { [DECORATION_KEY]: metadata } }, e);
    }
    if (owner && !hasHardShadow(styleMetadata(owner)?.style)) return e.isDeleted ? e : bumpVersion({ ...e, isDeleted: true });
    if (!owner || owner.isDeleted) return e.isDeleted ? e : bumpVersion({ ...e, isDeleted: true,
      customData: { ...e.customData, [DECORATION_KEY]: { ...e.customData[DECORATION_KEY], hiddenWithOwner: true } } });
    if (e.isDeleted && !e.customData[DECORATION_KEY].hiddenWithOwner) return e;
    const offset = shadowOffset(styleMetadata(owner)?.style);
    const next: StyleElement = { ...e, x: owner.x + offset.x, y: owner.y + offset.y, width: owner.width, height: owner.height, angle: owner.angle,
      roundness: owner.roundness, frameId: owner.frameId, groupIds: owner.groupIds, isDeleted: false, boundElements: null };
    if (e.customData[DECORATION_KEY].hiddenWithOwner) next.customData = { ...e.customData,
      [DECORATION_KEY]: { version: 1, ownerId: id } };
    return commitElement(next, e);
  });
}

function redirectDecorationBindings(elements: readonly StyleElement[]) {
  const byId = new Map(elements.map(e => [e.id, e])), attached = new Map<string, Set<string>>();
  const next = elements.map(e => {
    if (e.type !== 'arrow' || e.isDeleted) return e;
    const result: StyleElement = { ...e };
    for (const key of ['startBinding', 'endBinding']) {
      const binding = e[key], target = byId.get(binding?.elementId), ownerId = target && decorationOwner(target);
      if (!ownerId || byId.get(ownerId)?.isDeleted) continue;
      result[key] = { ...binding, elementId: ownerId };
      const arrows = attached.get(ownerId) || new Set<string>();
      arrows.add(e.id); attached.set(ownerId, arrows);
    }
    return commitElement(result, e);
  });
  return next.map(e => {
    const arrows = attached.get(e.id);
    if (!arrows) return e;
    const boundElements = [...(e.boundElements || [])];
    arrows.forEach(id => { if (!boundElements.some(b => b.id === id)) boundElements.push({ id, type: 'arrow' }); });
    return commitElement({ ...e, boundElements }, e);
  });
}
