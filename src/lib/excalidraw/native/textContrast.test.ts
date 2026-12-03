import { expect, it } from 'vitest';
import { ensureNativeTextContrast, textContrastRatio } from './textContrast';

const card = { id: 'card', type: 'rectangle', x: 0, y: 0, width: 300, height: 100,
  strokeColor: '#ced4da', backgroundColor: '#ffffff' };
const text = { id: 'label', type: 'text', x: 10, y: 10, width: 260, height: 40,
  fontSize: 14, strokeColor: '#ced4da', containerId: 'card', text: '成本\n前期硬件采购投入大' };
const rgb = (hex: string) => [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16)) as [number, number, number];
it('fixes actual pale card-label inheritance without changing the pale border or layout', () => {
  const [shape, result] = ensureNativeTextContrast([card, text], new Set(['label']));
  expect(shape).toBe(card);
  expect(result).toMatchObject({ x: 10, y: 10, width: 260, height: 40, text: text.text, fontSize: 14 });
  expect(textContrastRatio(rgb(String(result.strokeColor)), [255,255,255])).toBeGreaterThanOrEqual(4.5);
});
it('retains readable existing ink, unaffected text and stock-art lettering', () => {
  const dark = { ...text, strokeColor: '#333333' }, stock = { ...text, groupIds: ['logo__instance'] };
  expect(ensureNativeTextContrast([card, dark], new Set(['label']))[1]).toBe(dark);
  expect(ensureNativeTextContrast([card, text], new Set())[1]).toBe(text);
  expect(ensureNativeTextContrast([card, stock], new Set(['label']))[1]).toBe(stock);
});
it('darkens within each semantic colour family rather than imposing monochrome lettering', () => {
  const input = ['#91a7ff','#b2f2bb','#ffc078'].map((strokeColor,i) => ({ ...text, id: `t${i}`, strokeColor }));
  const result = ensureNativeTextContrast([card,...input], new Set(input.map(e=>e.id))).slice(1);
  expect(new Set(result.map(e=>e.strokeColor)).size).toBe(3);
  result.forEach(e=>expect(textContrastRatio(rgb(String(e.strokeColor)),[255,255,255])).toBeGreaterThanOrEqual(4.5));
});
it('uses the actual dark fill, not the outer light region, when choosing legible ink', () => {
  const darkCard = { ...card, backgroundColor: '#18202c' }, ink = { ...text, strokeColor: '#343a40' };
  const result = ensureNativeTextContrast([card,darkCard,ink],new Set(['label']))[2];
  expect(textContrastRatio(rgb(String(result.strokeColor)),rgb('#18202c'))).toBeGreaterThanOrEqual(4.5);
});
it('handles translucent regions and faded text while preserving hidden text and raster overlays', () => {
  const faded = { ...text, opacity: 20 }, region = { ...card, backgroundColor: '#222222', opacity: 10 };
  const result = ensureNativeTextContrast([region,faded],new Set(['label']))[1];
  expect(Number(result.opacity)).toBeGreaterThan(20);
  const hidden = { ...text, opacity: 0 }, image = { ...card, type: 'image' };
  expect(ensureNativeTextContrast([card,hidden],new Set(['label']))[1]).toBe(hidden);
  expect(ensureNativeTextContrast([image,text],new Set(['label']))[1]).toBe(text);
});
