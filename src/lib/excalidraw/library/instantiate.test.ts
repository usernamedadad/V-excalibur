import {expect,it} from "vitest";
import type {ExcalidrawElement} from "@excalidraw/excalidraw/element/types";
import {expandLibraryElements} from "./instantiate";
import {NativeDesign} from "../native/design";
import {recordSchema} from "../native/protocol";
const template=[{id:"shape",type:"rectangle",x:20,y:40,width:100,height:50,groupIds:["old"],boundElements:[{id:"label",type:"text"}]},
  {id:"label",type:"text",x:30,y:50,width:80,height:25,fontSize:20,text:"Users",containerId:"shape",groupIds:["old"],boundElements:[]}] as unknown as ExcalidrawElement[];
const placement={id:"users",libraryItemId:"lib-architecture-7",x:200,y:100,width:200,height:100,groupIds:["region"]};
const bounds=[20,40,120,90] as const;
it("fits a native asset without distortion and remaps ownership",()=>{
  const parts=expandLibraryElements(placement,template,bounds);
  expect(parts[0]).toMatchObject({id:"users",type:"rectangle",strokeColor:"transparent",groupIds:["users__instance","region"]});
  expect(parts[1]).toMatchObject({id:"users__part_0",x:200,y:100,width:200,height:100,boundElements:[{id:"users__part_1",type:"text"}]});
  expect(parts[2]).toMatchObject({containerId:"users__part_0",fontSize:40,x:220,y:120});
  expect(template[0].id).toBe("shape");
  expect(parts.every(e=>(e.groupIds as string[]).at(-1)==="region")).toBe(true);
  const standalone=expandLibraryElements({...placement,groupIds:[]},template,bounds);
  expect(standalone.every(e=>(e.groupIds as string[]).at(-1)==="users__instance")).toBe(true);
});
it("keeps preview identities stable and separates repeated instances",()=>{
  expect(expandLibraryElements(placement,template,bounds)).toEqual(expandLibraryElements(placement,template,bounds));
  const first=expandLibraryElements(placement,template,bounds),second=expandLibraryElements({...placement,id:"other"},template,bounds);
  expect(second.some(e=>first.some(a=>a.id===e.id))).toBe(false);
});
it('applies instance opacity to every editable part and the layout anchor',()=>{
  const hidden=expandLibraryElements({...placement,opacity:0},template,bounds);
  expect(hidden.every(e=>e.opacity===0)).toBe(true);
  const half=expandLibraryElements({...placement,opacity:50},template.map(e=>({...e,opacity:80})),bounds);
  expect(half[0].opacity).toBe(50);expect(half.slice(1).every(e=>e.opacity===40)).toBe(true);
});
it("removes all parts when the compound anchor is removed",()=>{
  const parts=expandLibraryElements(placement,template,bounds),design=new NativeDesign(parts);
  design.accept({type:"remove",ids:["users"]});design.accept({type:"upsert",elements:[{id:"heading",type:"text",x:0,y:0,text:"保留"}]});
  expect(()=>design.accept({type:"finish",title:"删除素材"})).not.toThrow();
  expect([...design.ids()]).toEqual(["heading"]);
});
it("allows connectors to valid compound instances but rejects invented assets",()=>{
  expect(()=>new NativeDesign().accept(recordSchema.parse({type:"upsert",elements:[{...placement,type:"library",libraryItemId:"missing"}]}))).toThrow();
  const design=new NativeDesign();design.accept(recordSchema.parse({type:"upsert",elements:[{...placement,type:"library"},
    {id:"to",type:"rectangle",x:500,y:100,width:100,height:100},
    {id:"edge",type:"arrow",x:400,y:150,points:[[0,0],[100,0]],start:{id:"users"},end:{id:"to"}}]}));
  expect(()=>design.accept({type:"finish",title:"素材连接"})).not.toThrow();
});
