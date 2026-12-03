import { expect, it } from 'vitest';
import { NativeDesign } from '@/lib/excalidraw/native/design';
import { NativeDraftRepair } from './nativeDraftRepair';

it('composes a delta correction of an unsaved generation without deleting from an empty user scene', () => {
  const first = new NativeDesign();
  first.accept({ type: 'upsert', elements: [{ id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 80 },
    { id: 'b', type: 'rectangle', x: 200, y: 0, width: 100, height: 80 }] });
  first.accept({ type: 'finish', title: '图' });
  const draft = new NativeDraftRepair(first, 'create'), correction = new NativeDesign(draft.scene);
  correction.accept({ type: 'remove', ids: ['b'] });
  correction.accept({ type: 'upsert', elements: [{ id: 'c', type: 'ellipse', x: 200, y: 0, width: 100, height: 80 }] });
  correction.accept({ type: 'finish', title: '修正图' });
  const result = draft.compose(correction, [], [], [], '补充主体');
  expect(result.records[0]).toEqual({ type: 'action', action: 'create' });
  expect(result.records.some(record => record.type === 'remove')).toBe(false);
  expect([...result.design.changes.keys()]).toEqual(['a', 'c']);
});
it('preserves untouched user geometry while combining draft edits and their correction', () => {
  const base = [{ id: 'old', type: 'rectangle', x: 30, y: 60, width: 100, height: 80 }];
  const first = new NativeDesign(base);
  first.accept({ type: 'upsert', elements: [{ id: 'new', type: 'ellipse', x: 200, y: 0, width: 60, height: 60 }] });
  first.accept({ type: 'finish', title: '图' });
  const draft = new NativeDraftRepair(first, 'edit'), correction = new NativeDesign(draft.scene);
  correction.accept({ type: 'upsert', elements: [{ id: 'new', type: 'ellipse', x: 220, y: 0, width: 80, height: 60 }] });
  correction.accept({ type: 'finish', title: '图' });
  const result = draft.compose(correction, base, [], [], '调整新主体');
  expect(result.design.base.get('old')).toEqual(base[0]);
  expect(result.design.changes.has('old')).toBe(false);
  expect(result.design.changes.get('new')?.width).toBe(80);
});
