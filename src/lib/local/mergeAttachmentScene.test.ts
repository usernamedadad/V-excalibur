import { expect, it } from 'vitest';
import { mergeAttachmentScene } from './mergeAttachmentScene';
import {nativeMotionMembers,nativeMotionTargets} from '../svgMotion/native';
it('preserves existing content and remaps imported labels, connections and groups',()=>{
  const before={elements:[{id:'a',type:'rectangle',x:10,y:20,width:100,height:60}],files:{original:{dataURL:'original'}}};
  const imported={elements:[{id:'a',type:'rectangle',x:0,y:0,width:40,height:30,boundElements:[{id:'label',type:'text'}]},
    {id:'label',type:'text',x:2,y:2,width:20,height:10,containerId:'a'},
    {id:'arrow',type:'arrow',x:40,y:15,width:50,height:0,startBinding:{elementId:'a'},points:[[0,0],[50,0]]}]};
  const snapshot=structuredClone(before);
  const result=mergeAttachmentScene(before,imported),elements=result.elements!;
  expect(before).toEqual(snapshot);
  expect(elements[0]).toEqual(before.elements[0]);
  expect(new Set(elements.map(element=>element.id)).size).toBe(4);
  expect(elements[1].x).toBe(158);
  expect(elements[2].containerId).toBe(elements[1].id);
  expect(elements[3].startBinding).toMatchObject({elementId:elements[1].id});
  expect(result.files).toEqual(before.files);
});
it('rejects incoming file-ID conflicts without overwriting originals',()=>{
  expect(()=>mergeAttachmentScene({files:{same:{}}},{elements:[{id:'a',x:0,y:0,width:1,height:1}],files:{same:{}}})).toThrow('标识冲突');
});

it('remaps animation paths and ownership while preserving inner-to-outer group order',()=>{
  const incoming={elements:[{id:'body',type:'rectangle',x:0,y:0,width:20,height:20,groupIds:['robot'],
    customData:{kept:'yes',autoFlowLibrary:{instanceId:'library-root',libraryItemId:'builtin-stock'},
      vexMotion:[{type:'path',pathId:'track',duration:1200}],vexMotionMembers:['eye']}},
    {id:'eye',type:'ellipse',x:5,y:5,width:5,height:5,groupIds:['face','robot']},
    {id:'track',type:'line',x:0,y:0,width:100,height:0,points:[[0,0],[100,0]]}]};
  const before=structuredClone(incoming),result=mergeAttachmentScene({elements:[]},incoming).elements!;
  expect(result[0].customData).toMatchObject({kept:'yes',autoFlowLibrary:{libraryItemId:'builtin-stock'},
    vexMotion:[{type:'path',pathId:result[2].id,duration:1200}],vexMotionMembers:[result[1].id]});
  const bodyGroups=result[0].groupIds as string[],eyeGroups=result[1].groupIds as string[];
  expect(eyeGroups.slice(1)).toEqual(bodyGroups);
  expect(new Set(eyeGroups).size).toBe(3);expect(eyeGroups.every(id=>id.length===36)).toBe(true);
  expect(incoming).toEqual(before);
});

it('does not animate the whole imported batch when a single actor had no original group',()=>{
  const incoming={elements:[{id:'actor',type:'ellipse',x:0,y:0,width:10,height:10,
    customData:{vexMotion:[{type:'path',pathId:'track',duration:1200}]}},
    {id:'track',type:'line',x:0,y:0,width:100,height:0,points:[[0,0],[100,0]]},
    {id:'station',type:'rectangle',x:100,y:0,width:20,height:20}]};
  const elements=mergeAttachmentScene({elements:[]},incoming).elements!;
  expect(nativeMotionMembers(String(elements[0].id),elements as unknown as Parameters<typeof nativeMotionMembers>[1]))
    .toEqual(new Set([elements[0].id]));
});

it('keeps valid animation IDs within the schema limit across repeated imports',()=>{
  const track='t'.repeat(100),incoming={elements:[{id:'actor',type:'ellipse',x:0,y:0,width:10,height:10,
    customData:{vexMotion:[{type:'path',pathId:track,duration:1200}]}},
    {id:track,type:'line',x:0,y:0,width:100,height:0,points:[[0,0],[100,0]]}]};
  const once=mergeAttachmentScene({elements:[]},incoming),twice=mergeAttachmentScene({elements:[]},once);
  const elements=twice.elements!;
  expect(nativeMotionTargets(elements as unknown as Parameters<typeof nativeMotionTargets>[0])).toHaveLength(1);
  expect(elements.every(element=>String(element.id).length===36)).toBe(true);
  expect(elements[0].customData).toMatchObject({vexMotion:[{type:'path',pathId:elements[1].id,duration:1200}]});
});
