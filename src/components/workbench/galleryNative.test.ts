import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('keeps air-quality relationships bound to editable grouped nodes', () => {
  const scene = JSON.parse(readFileSync('public/gallery/air-quality-platform.excalidraw', 'utf8'));
  type Element = { id: string; type: string; groupIds: string[]; startBinding?: {elementId:string}; endBinding?: {elementId:string}; boundElements?: {id:string}[] };
  const elements = scene.elements as Element[];
  const byId = new Map(elements.map(element => [element.id, element]));
  for (const arrow of elements.filter(element => element.type === 'arrow')) {
    for (const binding of [arrow.startBinding, arrow.endBinding]) {
      expect(binding).toBeTruthy();
      const node = byId.get(binding!.elementId)!;
      expect(node).toBeTruthy();
      expect(node.boundElements?.some(element => element.id === arrow.id)).toBe(true);
      expect(elements.filter(element => element.groupIds.includes(node.groupIds[0])).length).toBeGreaterThan(1);
    }
  }
});

it('uses moving connector strokes rather than particles in the Kubernetes preview', () => {
  const scene = JSON.parse(readFileSync('public/gallery/kubernetes-shop.excalidraw', 'utf8'));
  const targets = scene.elements.filter((element: { customData?: {vexMotion?:unknown} }) => element.customData?.vexMotion);
  expect(targets).toHaveLength(0);
  const svg=readFileSync('public/gallery/kubernetes-shop.svg','utf8');
  expect(svg).toContain('attributeName="stroke-dashoffset"');
  expect(svg).not.toContain('<animateMotion');
});
