import {expect,it} from 'vitest';
import {SubjectSketchDecoder,subjectSketch} from './sketches';
import {compositionFixture} from './composition.fixture';
const subjects=new Map(compositionFixture().subjects.map(s=>[s.id,s]));
it('previews complete primitive objects only and keeps quoted braces and point arrays intact',()=>{
 const decoder=new SubjectSketchDecoder();
 const head='{"subjects":[{"id":"web","viewport":{"width":120,"height":90},"elements":[';
 const shape={id:'body',type:'rectangle',x:0,y:0,width:100,height:60};
 const stroke={id:'line',type:'line',x:4,y:4,points:[[0,0],[30,20]]};
 decoder.feed(head+JSON.stringify(shape)+','+JSON.stringify(stroke).slice(0,-1));
 expect(subjectSketch(decoder.preview(),subjects,new Map()).elements).toHaveLength(1);
 decoder.feed('}');
 expect(subjectSketch(decoder.preview(),subjects,new Map()).elements).toHaveLength(2);
 expect(decoder.feed(']}]}',true)).toHaveLength(1);
 expect(decoder.preview()).toBeUndefined();
});
it('does not stream an auto-fitting motif and rejects overflow of a declared artboard',()=>{
 const decoder=new SubjectSketchDecoder();decoder.feed('{"subjects":[{"id":"web","elements":[{"id":"r","type":"rectangle","x":0,"y":0,"width":50,"height":30},');
 expect(decoder.preview()).toBeUndefined();
 expect(()=>subjectSketch({id:'web',viewport:{width:120,height:90},elements:[{id:'outside',type:'rectangle',x:100,y:0,width:80,height:30}]},subjects,new Map())).toThrow('超出固定画板');
 expect(()=>subjectSketch({id:'web',elements:[{id:'fake',type:'rectangle',x:100,y:100,width:30,height:30,artworkBounds:{width:1,height:1}}]},subjects,new Map())).toThrow('内部画板');
 expect(()=>subjectSketch({id:'web',viewport:{width:100,height:10},elements:[{id:'rotated',type:'rectangle',x:0,y:0,width:100,height:10,angle:Math.PI/2}]},subjects,new Map())).toThrow('超出固定画板');
});
