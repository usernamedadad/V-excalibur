import { expect, it } from 'vitest';
import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { layoutCardContents } from './cardContentLayout';
import { fitNativeLayout } from './layoutConstraints';

const bounds = (element: SceneElement) => [Number(element.x), Number(element.y),
  Number(element.x) + Number(element.width), Number(element.y) + Number(element.height)];
const measureText = (element: SceneElement, width: number) => ({ ...element, width,
  height: Math.ceil(String(element.originalText ?? element.text).length / Math.floor(width / 8)) * Number(element.fontSize) * 1.25 });
const card = (id: string, x: number): NativeSkeleton[] => [
  { id, type: 'rectangle', x, y: 90, width: 165, height: 150, children: [`${id}-icon`, `${id}-title`, `${id}-body`],
    contentSlots: { layout: 'icon-left', title: `${id}-title`, body: `${id}-body`, artwork: [`${id}-icon`] } },
  { id: `${id}-icon`, type: 'rectangle', x: x + 8, y: 110, width: 50, height: 50 },
  { id: `${id}-title`, type: 'text', x: x + 60, y: 110, text: '节点名称', fontSize: 17 },
  { id: `${id}-body`, type: 'text', x: x + 60, y: 140, text: '必须保留全部业务说明，允许在当前栏宽内换行', fontSize: 12 },
];
const fixture = (single = false) => {
  const declarations: NativeSkeleton[] = [
    { id: 'scope', type: 'rectangle', x: 0, y: 0, width: 430, height: 800,
      children: single ? ['a'] : ['a', 'b'], contentRows: single ? [['a']] : [['a', 'b']] },
    ...card('a', 20), ...(single ? [] : card('b', 245)),
    { id: 'neighbor', type: 'rectangle', x: 470, y: 0, width: 280, height: 800 },
  ];
  const scene = declarations.map(element => ({ ...element, ...(element.type === 'text'
    ? { originalText: element.text, width: 100, height: Number(element.fontSize) * 1.25 } : {}) })) as SceneElement[];
  return { declarations, scene };
};

it('fits an explicitly narrow peer row without forcing its cards through the neighboring column', () => {
  const { declarations, scene } = fixture(), snapshot = structuredClone(scene);
  const composed = layoutCardContents(scene, declarations, measureText, bounds);
  const after = fitNativeLayout(composed, declarations, bounds);
  const get = (id: string) => after.find(element => element.id === id)!;
  expect(Number(get('a').width)).toBeLessThanOrEqual(179);
  expect(get('a').width).toBe(get('b').width);
  expect(Number(get('scope').x) + Number(get('scope').width)).toBeLessThan(Number(get('neighbor').x));
  expect(get('neighbor')).toEqual(scene.at(-1));
  for (const id of ['a', 'b']) {
    const icon = get(`${id}-icon`), title = get(`${id}-title`), body = get(`${id}-body`);
    expect(Number(body.width)).toBeGreaterThanOrEqual(64);
    expect(body).toMatchObject({ originalText: declarations.find(element => element.id === body.id)!.text, fontSize: 12 });
    expect(title.fontSize).toBe(17);
    expect(Number(icon.x) + Number(icon.width)).toBeLessThanOrEqual(Number(title.x));
    expect(Number(title.x) + Number(title.width)).toBeLessThanOrEqual(Number(get(id).x) + Number(get(id).width));
  }
  expect(scene).toEqual(snapshot);
  expect(layoutCardContents(composed, declarations, measureText, bounds)).toEqual(composed);
});

it('preserves a narrow singleton card instead of enlarging it beyond its authored width', () => {
  const { declarations, scene } = fixture(true);
  const after = layoutCardContents(scene, declarations, measureText, bounds);
  expect(after.find(element => element.id === 'a')!.width).toBe(165);
});
