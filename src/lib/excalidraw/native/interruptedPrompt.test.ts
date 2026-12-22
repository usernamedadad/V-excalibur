import {describe,it,expect} from 'vitest';
import {rememberNativePrompt,clearNativePrompt,interruptedNativePrompt} from './interruptedPrompt';
import type {ProjectRecord} from '@/lib/shared/types';

function storage(){
  const items=new Map<string,string>();
  return {getItem:(key:string)=>items.get(key)??null,setItem:(key:string,value:string)=>void items.set(key,value),removeItem:(key:string)=>void items.delete(key)};
}
const project=(id='project',session:string|null='session-A',messages:ProjectRecord['messages']=[])=>({id,draftId:session||undefined,draftSessionId:session||undefined,messages});
describe('interrupted browser prompt',()=>{
  it('restores the exact input for the same project and draft session; user-only transcript is not terminal',()=>{
    const tab=storage(),p=project();
    rememberNativePrompt(tab,p,'request-A','Draw another diagram.');
    const recovered=interruptedNativePrompt(tab,project('project','session-A',[{id:'request-A:user',role:'user',content:'Draw another diagram.'}]));
    expect(recovered?.prompt).toBe('Draw another diagram.');
    expect(interruptedNativePrompt(tab,p)?.runId).toBe('request-A'); // not consumed before a durable recovery
    expect(interruptedNativePrompt(tab,project('other'))).toBeNull();
  });
  it('does not replay a terminal reply already committed to IndexedDB',()=>{
    const tab=storage(),p=project();
    rememberNativePrompt(tab,p,'request-A','Draw a diagram.');
    expect(interruptedNativePrompt(tab,project('project','session-A',[{id:'request-A:assistant',role:'assistant',content:'Saved'}]))).toBeNull();
    expect(interruptedNativePrompt(tab,p)).toBeNull();
  });
  it('invalidates a marker on draft switch, including first blank draft to generated draft',()=>{
    const tab=storage(),first=project('project',null);
    rememberNativePrompt(tab,first,'request-A','Draw this.');
    expect(interruptedNativePrompt(tab,project('project','session-B'))).toBeNull();
    expect(interruptedNativePrompt(tab,first)).toBeNull();
  });
  it('late completion cannot clear a newer request marker',()=>{
    const tab=storage(),p=project();
    rememberNativePrompt(tab,p,'request-A','A');
    rememberNativePrompt(tab,p,'request-B','B');
    clearNativePrompt(tab,p.id,'request-A');
    expect(interruptedNativePrompt(tab,p)?.prompt).toBe('B');
    clearNativePrompt(tab,p.id,'request-B');
    expect(interruptedNativePrompt(tab,p)).toBeNull();
  });
});
