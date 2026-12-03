import { expect, it } from 'vitest';
import { coordinateSubjectCaptions } from './subjectCaptions';
import type { SceneElement } from './design';
const text = (id: string, x: number, y: number): SceneElement => ({ id, type: 'text', text: id, x, y, width: 72, height: 24, fontSize: 18 });
const shape = (id: string, x: number, y: number, width: number, height: number): SceneElement => ({ id, type: 'rectangle', x, y, width, height });

it('separates free captions from library and self-drawn subjects within their card, without mutating artwork or text', () => {
  const icon = { ...shape('icon', 20, 20, 72, 50), customData: { autoFlowLibrary: { instanceId: 'icon', libraryItemId: 'lib-it-12' } } };
  const drawn = [shape('body', 200, 20, 60, 36), shape('part', 214, 15, 25, 15)].map(e => ({ ...e, groupIds: ['drawing'] }));
  const scene = [shape('card', 0, 0, 340, 150), icon, ...drawn, text('libraryCaption', 24, 62), text('drawingCaption', 204, 44)];
  const source = structuredClone(scene), after = coordinateSubjectCaptions(scene);
  expect(after.find(e => e.id === 'libraryCaption')!.y).toBeGreaterThan(70);
  expect(after.find(e => e.id === 'drawingCaption')!.y).toBeGreaterThan(56);
  expect(scene).toEqual(source);
  for (const e of source.filter(e => e.type !== 'text')) expect(after.find(v => v.id === e.id)).toEqual(e);
  expect(after.filter(e => e.type === 'text').map(e => e.text)).toEqual(['libraryCaption', 'drawingCaption']);
});

it('keeps intentional internal overlaps, bound labels and blocked captions, while respecting lines and containment', () => {
  const scene = [shape('card', 0, 0, 100, 60), text('a', 10, 10), text('b', 10, 20),
    { ...text('bound', 10, 10), containerId: 'card' },
    ...[shape('face', 200, 0, 60, 60), shape('eye', 216, 20, 10, 10), { ...text('internal', 204, 24), width: 32 }].map(e => ({ ...e, groupIds: ['art'] }))];
  const after = coordinateSubjectCaptions(scene);
  expect(after.find(e => e.id === 'bound')).toEqual(scene[3]);
  expect(after.filter(e => (e.groupIds as string[] || []).includes('art'))).toEqual(scene.slice(4));
  expect(after.find(e => e.id === 'a')).toEqual(scene[1]);
  expect(after.find(e => e.id === 'b')).toEqual(scene[2]);
});
