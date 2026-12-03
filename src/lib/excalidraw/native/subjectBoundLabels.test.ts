import { expect, it } from 'vitest';
import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { subjectArtwork } from './subjectCaptions';
import { layoutSubjectCards } from './subjectLayout';
import { declaredSubjectArtwork } from './declaredSubjectArtwork';

const fixture = () => {
  const card: SceneElement = { id: 'owner', type: 'rectangle', x: 750, y: 470, width: 340, height: 170 };
  const label: SceneElement = { id: 'owner-label', type: 'text', containerId: card.id, x: 755, y: 532.5,
    width: 194, height: 45, text: 'Three-line business description', fontSize: 12,
    textAlign: 'left', verticalAlign: 'middle' };
  const parts = [0, 1, 2].flatMap(index => {
    const id = `part-${index}`, y = 494 + index * 48;
    return [
      { id, type: 'rectangle', x: 764, y, width: 74, height: 42, groupIds: ['illustration'],
        boundElements: [{ type: 'text', id: `${id}-label` }] },
      { id: `${id}-label`, type: 'text', x: 790, y: y + 13.5, width: 22, height: 15,
        text: 'Pod', fontSize: 12, containerId: id, groupIds: [] },
    ] as SceneElement[];
  });
  const declaration: NativeSkeleton = { id: card.id, type: 'rectangle', x: 750, y: 470, width: 340, height: 170,
    label: { text: String(label.text), fontSize: 12 },
    children: parts.filter(element => element.type === 'rectangle').map(element => element.id), contentLayout: 'icon-left' };
  return { scene: [card, label, ...parts], declaration };
};

it('includes SDK-owned text in the complete grouped artwork even without matching group IDs', () => {
  const { scene } = fixture();
  expect([...subjectArtwork(scene)[0].ids].sort()).toEqual(scene.slice(2).map(element => element.id).sort());
});

it('fits a labeled native compound beside its business label without losing its child captions', () => {
  const { scene, declaration } = fixture(), snapshot = structuredClone(scene);
  const after = layoutSubjectCards(scene, [declaration]);
  const title = after.find(element => element.id === 'owner-label')!;
  expect(scene).toEqual(snapshot);
  expect(after[0]).toEqual(scene[0]);
  expect(after.map(element => element.id)).toEqual(scene.map(element => element.id));
  expect(title).toMatchObject({ text: scene[1].text, fontSize: 12 });
  for (let index = 0; index < 3; index++) {
    const part = after.find(element => element.id === `part-${index}`)!;
    const text = after.find(element => element.id === `part-${index}-label`)!;
    expect(Number(part.x) + Number(part.width)).toBeLessThanOrEqual(Number(title.x) - 10);
    expect(text).toMatchObject({ text: 'Pod', containerId: part.id, fontSize: 12 });
    expect(Number(text.x)).toBeGreaterThanOrEqual(Number(part.x));
    expect(Number(text.x) + Number(text.width)).toBeLessThanOrEqual(Number(part.x) + Number(part.width));
  }
  expect(layoutSubjectCards(after, [declaration])).toEqual(after);
});

it('does not let a nested labeled shape compete with its complete outer illustration', () => {
  const { scene, declaration } = fixture();
  const nested = scene.map(element => element.id === 'part-0'
    ? { ...element, groupIds: ['illustration', 'inner'] } : element);
  expect(declaredSubjectArtwork(nested, declaration)).toHaveLength(1);
  expect(layoutSubjectCards(nested, [declaration]).find(element => element.id === 'owner-label')!.x).not.toBe(755);
});

it('includes bound captions in explicitly owned artwork without group IDs', () => {
  const { scene, declaration } = fixture();
  const ungrouped = scene.map(element => ({ ...element, groupIds: [] }));
  const artwork = declaredSubjectArtwork(ungrouped, declaration);
  expect(artwork).toHaveLength(1);
  expect([...artwork[0].ids].sort()).toEqual(scene.slice(2).map(element => element.id).sort());
  expect(layoutSubjectCards(ungrouped, [declaration]).find(element => element.id === 'owner-label')!.x).not.toBe(755);
});

it('keeps the first and second layout identical when height limits the artwork before width does', () => {
  const { scene, declaration } = fixture();
  const short = scene.map(element => element.id === 'owner' ? { ...element, height: 118 }
    : element.id === 'part-2' ? { ...element, y: 602 } : element.id === 'part-2-label' ? { ...element, y: 615.5 } : element);
  const after = layoutSubjectCards(short, [{ ...declaration, height: 118 }]);
  expect(layoutSubjectCards(after, [{ ...declaration, height: 118 }])).toEqual(after);
});

it.each(['null', 'undefined'])('does not attach unbound text to an explicitly owned part named %s', id => {
  const { scene, declaration } = fixture();
  const part = { ...scene[2], id, groupIds: [], boundElements: [] };
  const note: SceneElement = { id: 'free-note', type: 'text', x: 790, y: 510,
    width: 22, height: 15, text: 'Independent', containerId: null };
  const artwork = declaredSubjectArtwork([scene[0], scene[1], part, note], { ...declaration, children: [id] });
  expect([...artwork[0].ids]).toEqual([id]);
});

it.each([{ isDeleted: true }, { opacity: 0 }])('ignores hidden bound labels when measuring explicitly owned artwork: %j', hidden => {
  const { scene, declaration } = fixture();
  const part = { ...scene[2], groupIds: [] };
  const label = { ...scene[3], x: 1000, y: 1000, ...hidden };
  const artwork = declaredSubjectArtwork([scene[0], scene[1], part, label], { ...declaration, children: [part.id] });
  expect(artwork[0]).toMatchObject({ x: 764, y: 494, right: 838, bottom: 536 });
});
