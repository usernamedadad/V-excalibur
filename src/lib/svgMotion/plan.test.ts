import {expect,it} from 'vitest';
import {resolveMotionScopes,transformedMotionBounds,type MotionScope} from './plan';
import type {MotionEffects} from './spec';
const pulse:MotionEffects=[{type:'scale',from:1,to:1.1,duration:1600}];
const fade:MotionEffects=[{type:'opacity',from:.4,to:1,duration:1200}];
const scope=(id:string,members:string[],effects=pulse):MotionScope=>({id,members:new Set(members),effects});

it('keeps disjoint actors and supports child effects inside an animated parent',()=>{
  const result=resolveMotionScopes([scope('parent',['parent','child']),scope('child',['child'],fade),scope('peer',['peer'])]);
  expect(result.warnings).toEqual([]);
  expect(result.chains.get('child')?.map(value=>value.id)).toEqual(['child','parent']);
  expect(result.chains.get('peer')?.map(value=>value.id)).toEqual(['peer']);
});

it('merges equivalent scope declarations without double-applying effects',()=>{
  const source=[scope('a',['a','b']),scope('b',['b','a'],[{...pulse[0],loop:true,delay:0}]),scope('c',['a','b'],fade)];
  const result=resolveMotionScopes(source);
  expect(result.scopes).toHaveLength(1);expect(result.scopes[0].effects).toEqual([...pulse,...fade]);
  expect(result.warnings).toEqual([]);expect(source[0].effects).toEqual(pulse);
});

it('retains compatible effects and warns only about truly incompatible duplicate settings',()=>{
  const result=resolveMotionScopes([scope('a',['a','b']),scope('b',['a','b'],[{type:'scale',from:1,to:2,duration:800},...fade])]);
  expect(result.scopes[0].effects).toEqual([...pulse,...fade]);expect(result.warnings).toHaveLength(1);
});

it('does not stop both actors when only one declared member has conflicting ownership',()=>{
  const result=resolveMotionScopes([scope('a',['a','shared']),scope('b',['b','shared']),scope('peer',['peer'])]);
  expect(result.chains.get('a')?.map(value=>value.id)).toEqual(['a']);
  expect(result.chains.get('b')?.map(value=>value.id)).toEqual(['b']);
  expect(result.chains.get('shared')).toHaveLength(1);expect(result.chains.get('peer')).toHaveLength(1);
  expect(result.warnings).toHaveLength(1);
});

it('does not give particle emitters ownership of an existing parent animation',()=>{
  const emitter={...scope('edge',['edge'],[{type:'path',pathId:'edge',duration:1200}]),emitter:true};
  const result=resolveMotionScopes([scope('parent',['parent','edge']),emitter]);
  expect(result.warnings).toEqual([]);expect(result.scopes).toHaveLength(2);
  expect(result.chains.get('edge')?.map(value=>value.id)).toEqual(['parent']);
});

it('does not let a target with no playable effects interfere with valid animation',()=>{
  const result=resolveMotionScopes([scope('missing-path',['a','b'],[]),scope('a',['a'])]);
  expect(result.warnings).toEqual([]);expect(result.scopes).toHaveLength(1);
});

it('expands the viewport for nested scaling and translated paths',()=>{
  const child=transformedMotionBounds([20,20,40,40],[30,30],[{type:'scale',from:1,to:2,duration:1200}]);
  const parent=transformedMotionBounds(child,[50,50],[{type:'scale',from:1,to:2,duration:1200},{type:'path',pathId:'track',duration:1200}],
    {points:[[50,50],[250,150]]});
  expect(child).toEqual([10,10,50,50]);expect(parent).toEqual([-30,-30,250,150]);
});

it('does not drag the world origin into a distant particle trajectory viewport',()=>{
  expect(transformedMotionBounds([-4,-4,4,4],[0,0],[{type:'path',pathId:'edge',duration:1200}],
    {points:[[10000,5000],[10100,5000]]})).toEqual([9996,4996,10104,5004]);
});
