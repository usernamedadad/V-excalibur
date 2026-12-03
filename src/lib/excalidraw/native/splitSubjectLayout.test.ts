import { expect, it } from 'vitest';
import type { SceneElement } from './design';
import { skeletonSchema, type NativeSkeleton } from './protocol';
import { layoutSubjectCards } from './subjectLayout';
import { subjectArtwork } from './subjectCaptions';
import { fitNativeLayout } from './layoutConstraints';
import { fitSubjectContents } from './subjectContents';

const library = (id: string, y: number, height: number): SceneElement[] => [
  { id, type: 'rectangle', x: 45, y, width: 60, height,
    customData: { autoFlowLibrary: { instanceId: id } } },
  { id: id + '-part', type: 'ellipse', x: 45, y, width: 60, height,
    strokeColor: '#176c83', customData: { autoFlowLibrary: { instanceId: id } } },
];
const frame: SceneElement = { id: 'subject', type: 'rectangle', x: 0, y: 100, width: 160, height: 180 };
const title: SceneElement = { id: 'caption', type: 'text', x: 30, y: 175, width: 100, height: 30,
  text: '完整名称', fontSize: 20, containerId: 'subject', verticalAlign: 'middle' };
const declared = skeletonSchema.parse({ ...frame, label: { text: title.text }, children: ['upper', 'lower'], contentLayout: 'icon-top' });
const region: NativeSkeleton = { id: 'scope', type: 'rectangle', x: -20, y: 80, width: 400, height: 260,
  children: ['subject'], contentRows: [['subject']] };
const scene = () => [frame, title, ...library('upper', 105, 122), ...library('lower', 225, 78)];
const bounds = (e: SceneElement) => [Number(e.x), Number(e.y), Number(e.x) + Number(e.width), Number(e.y) + Number(e.height)];

it('jointly fits two separately authored objects on either side of the unchanged complete caption', () => {
  const before = scene(), snapshot = structuredClone(before);
  const after = layoutSubjectCards(before, [region, declared]);
  const get = (id: string) => after.find(e => e.id === id)!;
  const upper = bounds(get('upper')), lower = bounds(get('lower')), caption = bounds(get('caption')), box = bounds(get('subject'));
  expect(upper[3]).toBeLessThanOrEqual(caption[1] - 10);
  expect(lower[1]).toBeGreaterThanOrEqual(caption[3] + 10);
  expect(lower[3]).toBeLessThanOrEqual(box[3] - 12);
  expect(caption[1] + 15).toBeCloseTo((box[1] + box[3]) / 2);
  expect(get('caption')).toMatchObject({ text: '完整名称', fontSize: 20, containerId: 'subject' });
  expect(get('lower-part').strokeColor).toBe('#176c83');
  expect(before).toEqual(snapshot);
  expect(after.map(e => e.id)).toEqual(before.map(e => e.id));
  expect(layoutSubjectCards(after, [region, declared])).toEqual(after);
  // A local card is not a region: region padding must not expand and recenter
  // its already measured content a second time.
  expect(fitNativeLayout(after, [declared], bounds)).toEqual(after);
});

it('coordinates bands only for a declared family with the same complete composition', () => {
  const second = scene().map(e => ({ ...e, id: e.id + '-2', x: Number(e.x) + 200,
    ...(e.containerId ? { containerId: 'subject-2' } : {}),
    ...(e.customData ? { customData: { autoFlowLibrary: { instanceId: String(e.id).replace('-part', '') + '-2' } } } : {}) }));
  const other = skeletonSchema.parse({ ...declared, id: 'subject-2', x: 200, children: ['upper-2', 'lower-2'] });
  const peers = { ...region, children: ['subject', 'subject-2'], contentRows: [['subject', 'subject-2']] };
  const before = [...scene(), ...second];
  const after = layoutSubjectCards(before, [peers, declared, other]);
  expect(after.find(e => e.id === 'subject')!.height).toBe(after.find(e => e.id === 'subject-2')!.height);
  expect(after.find(e => e.id === 'caption')!.y).toBe(after.find(e => e.id === 'caption-2')!.y);
});

it('recognizes a grouped outline with its distinguishing text as one intact self-drawn subject', () => {
  const before = [frame, title,
    { id: 'upper', type: 'ellipse', x: 50, y: 112, width: 50, height: 50, groupIds: ['symbol'] },
    { id: 'mark', type: 'text', x: 62, y: 124, width: 20, height: 25, text: '¥', fontSize: 20, groupIds: ['symbol'] },
    ...library('lower', 230, 60)];
  expect(subjectArtwork(before).find(a => a.id === 'symbol')?.ids.has('mark')).toBe(true);
  const after = layoutSubjectCards(before, [declared]);
  expect(bounds(after.find(e => e.id === 'upper')!)[3]).toBeLessThan(bounds(after[1])[1]);
  expect(bounds(after.find(e => e.id === 'lower')!)[1]).toBeGreaterThan(bounds(after[1])[3]);
  expect(after.find(e => e.id === 'mark')!.text).toBe('¥');
});

it('does not grow a subject into unplanned neighbours or infer a composition for mixed-role process nodes', () => {
  const before = scene();
  expect(layoutSubjectCards(before, [declared])).toEqual(before);
  expect(layoutSubjectCards(before, [])).toBe(before);
  const oneSide = before.map(e => e.id.startsWith('lower') ? { ...e, y: 110 } : e);
  expect(layoutSubjectCards(oneSide, [region, declared])).toEqual(oneSide);
  const blocked = [...scene(), { id: 'note', type: 'rectangle', x: 12, y: 112, width: 136, height: 60 }];
  expect(layoutSubjectCards(blocked, [region, declared])).toEqual(blocked);
});

it('does not reinterpret a complete labelled card group as its own interior illustration', () => {
  const before = [{ ...frame, groupIds: ['whole'] }, { ...title, groupIds: ['whole'] },
    { id: 'body', type: 'text', x: 25, y: 230, width: 100, height: 20, text: '补充说明', fontSize: 14, groupIds: ['whole'] }];
  const d = skeletonSchema.parse({ ...declared, children: ['body'] });
  expect(fitSubjectContents(before, [d])).toEqual(before);
  expect(layoutSubjectCards(before, [d])).toEqual(before);
});
