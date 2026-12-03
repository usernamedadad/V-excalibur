import {expect,it} from 'vitest';
import {sceneObstacles} from './pathObstacles';
const node=(id:string,x:number,y:number,width=100,height=70)=>({id,type:'rectangle',x,y,width,height});
const arrow=(id:string,a:string,b:string)=>({id,type:'arrow',x:0,y:0,points:[[0,0],[10,10]],startBinding:{elementId:a},endBinding:{elementId:b}});
it('keeps a connected application window solid even when its artwork has decorative child shapes',()=>{
 const scene=[node('app',0,0),node('badge',10,10,20,20),node('peer',200,0),arrow('call','app','peer')];
 expect(sceneObstacles(scene).map(o=>o.id)).toContain('app');
});
it('keeps a connected scope permeable when it contains a genuine graph of independent subjects',()=>{
 const scene=[node('scope',0,0,400,200),node('a',20,20),node('b',200,20),node('outside',500,0),arrow('ab','a','b'),arrow('support','scope','outside')];
 expect(sceneObstacles(scene).map(o=>o.id)).not.toContain('scope');
});
it('protects the invisible connection owner of a visible compound application',()=>{
 const scene=[{...node('owner',0,0),opacity:0},node('window',4,4,90,60),node('dot',10,10,6,6),node('peer',200,0),arrow('call','owner','peer')];
 expect(sceneObstacles(scene).map(o=>o.id)).toContain('owner');
 expect(sceneObstacles([{...node('hidden',0,0),opacity:0}])).toEqual([]);
});
