import {expect,it} from 'vitest';
import {NativeDesign,type SceneElement} from './design';

const box=(id:string):SceneElement=>({id,type:'rectangle',x:0,y:0,width:100,height:60});
it('includes selected labels and stock parts without mutating the caller selection or admitting neighbours',()=>{
 const source=[box('card'),{id:'label',type:'text',x:5,y:5,text:'原文',containerId:'card'},box('stock'),
  {...box('part'),customData:{autoFlowLibrary:{instanceId:'stock',libraryItemId:'fixture-stock'}}},box('neighbour')];
 const selected=Object.freeze(['card','stock']);
 for(let i=0;i<2;i++){
  const design=new NativeDesign(source,selected);
  expect(()=>design.accept({type:'upsert',elements:[{id:'label',type:'text',x:5,y:5,text:'修改'},
   {id:'part',type:'rectangle',x:0,y:0,width:100,height:60}]})).not.toThrow();
  expect(()=>design.accept({type:'upsert',elements:[{id:'neighbour',type:'rectangle',x:0,y:0,width:100,height:60}]})).toThrow('选区外');
 }
 expect(selected).toEqual(['card','stock']);
});

it('keeps a valid large selection within the request budget when its labels are already selected',()=>{
 const source=Array.from({length:750},(_,i)=>[box('card-'+i),{
  id:'label-'+i,type:'text',x:5,y:5,text:String(i),containerId:'card-'+i,
 }]).flat();
 const selected=source.map(element=>element.id);
 new NativeDesign(source,selected);new NativeDesign(source,selected);
 expect(selected).toHaveLength(1500);
 expect(new Set(selected).size).toBe(1500);
});

it('counts live IDs once when updating a large drawing and excludes deleted elements',()=>{
 const source=Array.from({length:2000},(_,i)=>box('item-'+i));
 const design=new NativeDesign(source);
 expect(()=>design.accept({type:'upsert',elements:[{id:'item-0',type:'rectangle',x:20,y:0,width:100,height:60}]})).not.toThrow();
 design.accept({type:'remove',ids:['item-1']});
 expect(()=>design.accept({type:'upsert',elements:[{id:'replacement',type:'rectangle',x:0,y:0,width:100,height:60}]})).not.toThrow();
 expect(design.ids().size).toBe(2000);
 expect(()=>design.accept({type:'upsert',elements:[{id:'excess',type:'rectangle',x:0,y:0,width:100,height:60}]})).toThrow('场景元素过多');
});
