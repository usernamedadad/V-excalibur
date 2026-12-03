import { describe, expect, it } from 'vitest';
import { applyRectCorners, cornerMetadata, CORNER_OPTIONS, sceneCorners } from './corners';
import { applySceneAppearance, unstyleAppearance } from './appearance';
import { isStyleDecoration, type StyleElement } from './metadata';

const box = (id: string, extra: Record<string, unknown> = {}): StyleElement => ({ id, type: 'rectangle', x: 40, y: 60,
  width: 180, height: 90, strokeColor: '#1e1e1e', backgroundColor: '#d0ebff', strokeWidth: 2, roughness: 1,
  opacity: 100, fillStyle: 'solid', roundness: null, groupIds: [], isDeleted: false, version: 1, ...extra });
const source = () => [box('a'), box('b', {x:300,roundness:{type:3}}), box('diamond', {type:'diamond'}),
  box('ellipse',{type:'ellipse'}),box('arrow',{type:'arrow',points:[[0,0],[100,0]],startBinding:{elementId:'a'}})];
const geometry = (elements: StyleElement[]) => elements.filter(e=>!isStyleDecoration(e)).map(e=>Object.fromEntries(
  ['id','type','x','y','width','height','points','startBinding','endBinding','text'].map(key=>[key,e[key]])));
describe('independent rectangle corners', () => {
  it.each(CORNER_OPTIONS)('%s preserves layout and all non-rectangle shapes', value => {
    const original=source(), next=applyRectCorners(original,value);
    expect(geometry(next)).toEqual(geometry(original));
    expect(next.slice(2)).toEqual(original.slice(2));
    expect(next.slice(0,2).map(e=>e.roundness)).toEqual(value==='original'?[null,{type:3}]:value==='rounded'?[{type:3},{type:3}]:[null,null]);
  });
  it('restores mixed original corners after repeated changes and JSON save/reopen', () => {
    const original=source();let current=original;
    for(let i=0;i<4;i++)for(const value of CORNER_OPTIONS)current=applyRectCorners(JSON.parse(JSON.stringify(current)),value);
    const restored=applyRectCorners(current,'original');
    expect(restored.map(e=>e.roundness)).toEqual(original.map(e=>e.roundness));
    expect(restored.some(cornerMetadata)).toBe(false);
  });
  it('keeps colors and corners independent, with matching shadow corners', () => {
    let current=applySceneAppearance(source(),'comic','rounded');
    const first=current.find(e=>e.id==='a')!;
    expect(current.find(e=>e.customData?.vexStyleDecoration?.ownerId==='a')?.roundness).toEqual(first.roundness);
    current=applySceneAppearance(current,'clean','rounded');
    expect(current.find(e=>e.id==='a')?.roundness).toEqual({type:3});
    current=applySceneAppearance(current,'comic','square');
    expect(current.find(e=>e.id==='a')?.roundness).toBeNull();
    expect(current.find(e=>e.customData?.vexStyleDecoration?.ownerId==='a')?.roundness).toBeNull();
    const restored=applySceneAppearance(current,'original','original');
    expect(restored.find(e=>e.id==='a')?.backgroundColor).toBe('#d0ebff');
    expect(restored.find(e=>e.id==='b')?.roundness).toEqual({type:3});
  });
  it('protects library graphics and model-drawn illustrations', () => {
    const parts=[box('library',{groupIds:['icon__instance']}),box('image',{type:'image'}),
      ...[0,1,2].map(i=>box(`drawing-${i}`,{groupIds:['drawn-truck'],width:10,height:10,x:i*12}))];
    expect(applyRectCorners(parts,'rounded')).toEqual(parts);
  });
  it('keeps manual edits and restores a missing original roundness property', () => {
    const missing=box('missing');delete missing.roundness;
    const updated=applyRectCorners([missing],'rounded').map(e=>({...e,roundness:null,text:'手动修改',x:200}));
    expect(applyRectCorners(updated,'original')[0]).toMatchObject({roundness:null,text:'手动修改',x:200});
    expect(Object.hasOwn(applyRectCorners(applyRectCorners([missing],'rounded'),'original')[0],'roundness')).toBe(false);
  });
  it('strips all presentation metadata from model input', () => {
    const result=unstyleAppearance(applySceneAppearance(source(),'comic','rounded'));
    expect(result.some(e=>e.customData?.vexSceneStyle||e.customData?.vexRectCorners||isStyleDecoration(e))).toBe(false);
    expect(result.map(e=>e.roundness)).toEqual(source().map(e=>e.roundness));
  });
  it('reapplying the same options does not continually increase element versions', () => {
    const scene=applySceneAppearance(source(),'comic','rounded');
    expect(applySceneAppearance(scene,'comic','rounded')).toEqual(scene);
    expect(sceneCorners(scene)).toBe('rounded');
  });
});
