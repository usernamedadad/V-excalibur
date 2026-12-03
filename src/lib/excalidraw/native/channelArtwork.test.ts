import {expect,it} from 'vitest';
import {resolveConnection} from './connection';
const node=(id:string,x:number)=>({id,type:'rectangle',x,y:100,width:100,height:60,angle:0});
const connection={start:{id:'a',side:'left' as const},end:{id:'b',side:'left' as const},channels:[{axis:'x' as const,side:'min' as const,of:'scene' as const,gap:40}]};
it('routes a scene corridor around a library owner without treating rotated artwork parts as endpoints',()=>{
 const data={autoFlowLibrary:{instanceId:'bell',libraryItemId:'fixture'}};
 const scene=[node('a',100),node('b',300),{...node('bell',500),customData:data},
  {...node('bell__part_6',510),width:4,height:6,angle:.703,customData:data}];
 expect(()=>resolveConnection('back',connection,scene)).not.toThrow();
 expect(()=>resolveConnection('bad',{...connection,end:{id:'bell__part_6',side:'left'}},scene)).toThrow();
});
it('accounts for unrelated rotated shapes in whole-scene bounds while keeping explicit rotated references strict',()=>{
 const scene=[node('a',100),node('b',300),{...node('rotated',0),angle:Math.PI/4}];
 expect(()=>resolveConnection('back',connection,scene)).not.toThrow();
 expect(()=>resolveConnection('bad',{...connection,channels:[{axis:'x',side:'min',of:['rotated'],gap:40}]},scene)).toThrow();
});
