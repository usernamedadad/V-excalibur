import {expect,it,vi} from 'vitest';
import {NativeDesign} from './design';
import {NativeSceneConverter} from './convert';
import {length,pathPoints} from './pathGeometry';
import {refineDraftCorridors} from './draftRoutePolicy';
import {skeletonSchema} from './protocol';

vi.mock('@/lib/converter/loadSkeletonFonts',()=>({loadSkeletonFonts:vi.fn()}));
vi.mock('@excalidraw/excalidraw',()=>({FONT_FAMILY:{},
 getCommonBounds:(es:Record<string,number>[])=>[Math.min(...es.map(e=>e.x)),Math.min(...es.map(e=>e.y)),
  Math.max(...es.map(e=>e.x+e.width)),Math.max(...es.map(e=>e.y+e.height))],
 restoreElements:(es:unknown[])=>es,
 convertToExcalidrawElements:(es:Record<string,unknown>[])=>es.map(e=>({...e,
  ...(e.start?{startBinding:{elementId:(e.start as {id:string}).id,focus:0,gap:1}}:{}),
  ...(e.end?{endBinding:{elementId:(e.end as {id:string}).id,focus:0,gap:1}}:{})})),
}));
const scene=[{id:'phone',type:'rectangle' as const,x:200,y:0,width:60,height:90},
 {id:'gateway',type:'rectangle' as const,x:150,y:230,width:160,height:60},
 {id:'peer',type:'rectangle' as const,x:500,y:0,width:100,height:90},
 {id:'edge',type:'arrow' as const,x:0,y:0,connection:{start:{id:'phone',side:'right' as const},
  end:{id:'gateway',side:'right' as const},channels:[{axis:'x' as const,side:'max' as const,of:['phone','gateway','peer'],gap:24}]}}];
async function render(prompt:string){
 const design=new NativeDesign();design.accept({type:'upsert',elements:scene.map(e=>skeletonSchema.parse(e))});design.accept({type:'finish',title:'架构图'});
 const converter=new NativeSceneConverter(design,prompt);return {preview:await converter.render(),final:await converter.render(true)};
}
it('shortens a fresh model corridor while preserving the two actual endpoint identities',async()=>{
 const {preview,final}=await render('画一张系统架构图，手机经网关访问服务');
 const before=preview.find(e=>e.id==='edge')!,after=final.find(e=>e.id==='edge')!;
 expect(length(pathPoints(after)!)).toBeLessThan(200);
 expect(pathPoints(after)).toEqual(pathPoints(before));
 expect(after.startBinding).toMatchObject({elementId:'phone'});expect(after.endBinding).toMatchObject({elementId:'gateway'});
 expect(final.filter(e=>e.type!=='arrow')).toEqual(preview.filter(e=>e.type!=='arrow'));
});
it('preserves a corridor explicitly requested by the user',async()=>{
 const {preview,final}=await render('系统架构图，箭头从右侧连出并绕到右边');
 expect(pathPoints(final.find(e=>e.id==='edge')!)).toEqual(pathPoints(preview.find(e=>e.id==='edge')!));
});
it('does not mistake a nearby ban on adding technology choices for a fixed arrow route',()=>{
 expect(refineDraftCorridors('在线书店架构图，箭头克制、端点方向准确、不穿图文；不额外指定技术栈或添加说明面板。')).toBe(true);
});
