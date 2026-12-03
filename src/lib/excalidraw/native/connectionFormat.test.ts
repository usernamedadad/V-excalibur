import {expect,it} from 'vitest';
import {NativeSceneDecoder} from './sceneStream';
it('explains a real channels-only mixed arrow rather than reporting a misleading origin error',()=>{
 const value={action:'create',title:'审批',note:'图',elements:[{id:'a-modify-resub',type:'arrow',x:200,y:390,
  points:[[0,0],[0,-95],[300,0]],connection:{channels:[{axis:'y',side:'min',of:['scene'],gap:40}]}}]};
 expect(()=>new NativeSceneDecoder(true).feed(JSON.stringify(value),true)).toThrow('必须同时声明真实start/end');
});
