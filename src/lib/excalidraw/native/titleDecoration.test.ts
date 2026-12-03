import { expect, it } from 'vitest';
import { fitTitleDecorations } from './titleDecoration';
import type { NativeSkeleton } from './protocol';

const heading = { id: 'heading', type: 'text', x: 270, y: 24, width: 484, height: 55,
  fontSize: 44, text: '小型软件团队组织结构图', groupIds: ['header'] };
const marker = { id: 'accent', type: 'rectangle', x: 250, y: 18, width: 340, height: 56,
  backgroundColor: '#e9ecef', strokeColor: 'transparent', groupIds: ['header'] };
const declarations = [marker, heading] as NativeSkeleton[];
it('fits the reported long heading without shrinking text or turning a marker into a framed badge', () => {
  const [background, text] = fitTitleDecorations([marker, heading], declarations);
  expect(background.x).toBeLessThan(Number(text.x));
  expect(Number(background.x) + Number(background.width)).toBeGreaterThan(Number(text.x) + Number(text.width));
  expect(background.strokeColor).toBe('transparent');
  expect(text).toBe(heading);
  expect(marker.width).toBe(340);
});
it('centers a short heading in its capsule with measured padding instead of an empty right half', () => {
  const capsule = { ...marker, x: 55, y: 18, width: 300, height: 52, strokeColor: '#999', groupIds: [] };
  const title = { ...heading, x: 70, y: 22, width: 210, height: 52.5, fontSize: 42, groupIds: [] };
  const [background, text] = fitTitleDecorations([capsule, title], [capsule, title] as NativeSkeleton[]);
  expect(Number(text.x) + Number(text.width) / 2).toBe(205);
  expect(Number(background.x) + Number(background.width) / 2).toBe(205);
  expect(background.width).toBeLessThan(300);
  expect(Number(background.height)).toBeGreaterThan(Number(text.height));
});
it('moves an open highlight with a title displaced during measured layout', () => {
  const moved = { ...heading, y: -40 };
  const [background] = fitTitleDecorations([marker, moved], declarations);
  expect(Number(background.y)).toBeLessThan(-40);
  expect(Number(background.y) + Number(background.height)).toBeGreaterThan(15);
});
it('repairs the reported detached roadmap highlight using the authored association', () => {
  const backdrop = { ...marker, x: 52, y: 28, width: 260, height: 48, groupIds: [] };
  const title = { ...heading, x: 56, y: 32, width: 456.768, height: 40, fontSize: 32, groupIds: [] };
  const measured = { ...title, y: -39.9 };
  const [result] = fitTitleDecorations([backdrop, measured], [backdrop, title] as NativeSkeleton[]);
  expect(Number(result.y)).toBeLessThan(measured.y);
  expect(Number(result.width)).toBeGreaterThan(title.width);
});
it('preserves underlines, deliberate mid-phrase patches and multi-content compositions', () => {
  const patches = [{ ...marker, height: 5, y: 78 }, { ...marker, x: 400, width: 150 },
    { ...marker, children: ['heading', 'subtitle'] }];
  for (const patch of patches) {
    const scene = [patch, heading];
    expect(fitTitleDecorations(scene, [patch, heading] as NativeSkeleton[])[0]).toBe(patch);
  }
});
it('does not resize functional nodes or a background enclosing a second text role', () => {
  const subtitle = { id: 'subtitle', type: 'text', x: 300, y: 60, width: 100, height: 12, fontSize: 12 };
  expect(fitTitleDecorations([marker, heading, subtitle], declarations)[0]).toBe(marker);
  const edge: NativeSkeleton = { id: 'edge', type: 'arrow', x: 0, y: 0,
    connection: { start: { id: 'accent', side: 'bottom' }, end: { id: 'node', side: 'top' } } };
  expect(fitTitleDecorations([marker, heading], [...declarations, edge])[0]).toBe(marker);
});
it('does not treat large free lettering in a body card as the main header', () => {
  const body = { ...marker, id: 'body', y: 300 }, bodyText = { ...heading, id: 'body-text', y: 306 };
  const result = fitTitleDecorations([marker, heading, body, bodyText], [...declarations, body, bodyText] as NativeSkeleton[]);
  expect(result[2]).toBe(body);
  expect(result[3]).toBe(bodyText);
});
