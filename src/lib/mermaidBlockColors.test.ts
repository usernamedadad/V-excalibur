import { expect, it } from 'vitest';
import { planMermaidBlockColors, type BlockColorBounds } from './mermaidBlockColors';

function matrix() {
  return Array.from({ length: 24 }, (_, i) => ({ x: i % 4 * 110, y: Math.floor(i / 4) * 50, width: 100, height: 40 }));
}
it('keeps each comparison column consistent and spanning annotations neutral', () => {
  const boxes = [...matrix(), { x: 0, y: 350, width: 430, height: 40 }];
  const colors = planMermaidBlockColors(boxes);
  for (let column = 0; column < 4; column++) {
    expect(new Set(colors.slice(0, 24).filter((_, i) => i % 4 === column).map(color => color.index)).size).toBe(1);
  }
  expect(colors[1]).toEqual({ index: 0, pale: false });
  expect(colors[5]).toEqual({ index: 0, pale: true });
  expect(colors[0]).toEqual({ index: -1, pale: true });
  expect(colors.at(-1)).toEqual({ index: -1, pale: true });
});
it('is independent of SVG DOM order, text and generated IDs', () => {
  const boxes = matrix(), expected = planMermaidBlockColors(boxes);
  expect(planMermaidBlockColors([...boxes].reverse()).reverse()).toEqual(expected);
});
it('does not invent color categories for an unstructured row or invalid geometry', () => {
  const boxes: BlockColorBounds[] = [{ x: 0, y: 0, width: 100, height: 40 },
    { x: 110, y: 0, width: 100, height: 40 }, { x: 220, y: 0, width: 0, height: 0 }];
  expect(new Set(planMermaidBlockColors(boxes).map(color => color.index)).size).toBe(1);
});
it('supports an empty header corner and a full-width footer', () => {
  const boxes = matrix().slice(1);
  const colors = planMermaidBlockColors(boxes);
  expect(colors[0]).toEqual({ index: 0, pale: false });
  expect(colors[3]).toEqual({ index: -1, pale: true });
  expect(colors[4]).toEqual({ index: 0, pale: true });
});
