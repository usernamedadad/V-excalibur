import { expect, it } from 'vitest';
import { planEdits } from './editPlan';
import { sceneQuality } from './quality';

const node = { id: 'a', type: 'rectangle', x: 0, y: 0, width: 40, height: 40 };
const label = { ...node, id: 'b', type: 'text', containerId: 'a', text: 'Order' };
const edge = { id: 'e', type: 'arrow', startBinding: { elementId: 'a' }, points: [[0,0],[120,0]] };
const other = { ...node, id: 'c', x: 120 };
const original = [node, label, edge, other];

it('applies a whole attachment group without accepting an unrelated deletion', () => {
  const candidate = [{ ...node, x: 8 }, { ...label, containerId: null }, { ...edge, startBinding: null }];
  const plan = planEdits(original, candidate);
  expect(plan.groups).toHaveLength(2);
  expect(plan.select(['a']).elements).toEqual([...candidate,other]);
  expect(plan.select(['c']).elements).toEqual(original.slice(0,3));
  expect(plan.select([]).elements).toBe(original);
  expect(() => plan.select(['unknown'])).toThrow();
});

it('protects a locked host even when only its label was changed', () => {
  const locked = { ...node, locked: true };
  const plan = planEdits([locked,label,other], [locked,{...label,text:'New'}, {...other,x:160}]);
  expect(plan.defaults).toEqual(['c']);
  expect(() => plan.select(['b'])).toThrow(/locked/);
  expect(plan.select(plan.defaults).elements[1]).toEqual(label);
});

it('requires explicit approval of additions outside a selected group', () => {
  const plan = planEdits(original,[{...node,x:4}, label, edge, other, {...node,id:'d'}], ['a']);
  expect(plan.defaults).toEqual(['a']);
  expect(plan.groups[1].outside).toBe(true);
  expect(plan.select(['a']).elements).toHaveLength(4);
});

it('keeps grouped artwork atomic across deletion and replacement', () => {
  const groupIds = ['old'];
  const plan = planEdits([{...node,groupIds},{...other,groupIds}], [{...node,x:44}]);
  expect(plan.groups[0].ids).toEqual(['a','c']);
  expect(planEdits(original, [{...node,x:4}], [], true).groups).toHaveLength(1);
});

it('reports missing reverse and forward references without guessing curved paths', () => {
  const result = sceneQuality([{ ...other, boundElements: [{ id:'missing' }] }, { ...edge, roundness:{type:2} }]);
  expect(result.metrics).toMatchObject({ dangling:2, measured:0, arrows:1 });
});
