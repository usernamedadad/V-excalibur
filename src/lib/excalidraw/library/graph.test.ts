import { expect, it } from 'vitest';
import { graphRecords, parseLinks, resolveSubjects } from './graph';
import { recordSchema } from '../native/protocol';
import { NativeDesign } from '../native/design';

it('parses a shared path once and rejects dangling and reflexive links', () => {
  expect(parseLinks('1→2→3，1->2->4',4)).toEqual([
    {from:'1',to:'2'},{from:'2',to:'3'},{from:'2',to:'4'},
  ]);
  expect(parseLinks('',3)).toEqual([]);
  expect(parseLinks('1',1)).toEqual([]);
  expect(()=>parseLinks('1->5',4)).toThrow();
  expect(()=>parseLinks('2→2',3)).toThrow();
});
it('does not invent an identity for unknown labels or override explicit opt-out', () => {
  const nodes = [{id:'a',label:'Internal cache X1'},{id:'b',label:'Redis',asset:'none'}];
  expect(resolveSubjects({nodes,edges:[]}).map(n=>n.asset)).toEqual([undefined,undefined]);
  expect(()=>resolveSubjects({nodes:[nodes[0],nodes[0]],edges:[]})).toThrow('Duplicate');
  expect(()=>resolveSubjects({nodes,edges:[{from:'a',to:'z'}]})).toThrow('Invalid edge');
});
it('compiles selected personal artwork into native, grouped and connected subjects', async () => {
  const {records} = await graphRecords({nodes:[
    {id:'a',label:'Input',asset:'mine'},{id:'b',label:'Check',asset:'none'},
  ],edges:[{from:'a',to:'b'}]},['mine']);
  const design = new NativeDesign([],[],['mine']);
  for (const record of records) design.accept(recordSchema.parse(record));
  design.assertComplete();
  expect(design.changes.get('a__card_art0')?.groupIds).toEqual(expect.arrayContaining(['_group-a']));
  expect(design.changes.get('_edge0')?.connection).toMatchObject({start:{id:'a'},end:{id:'b'}});
});

it('resolves neutral roles in business names without assigning vendors by suffix', () => {
  const nodes = ['支付消息队列','库存服务','Customer search service','Redis mirror','SomeRedis'].map((label,i)=>({label,id:String(i)}));
  const assets = resolveSubjects({nodes,edges:[]}).map(n=>n.asset);
  expect(assets.slice(0,3).every(asset=>asset?.startsWith('lib-system-symbols-'))).toBe(true);
  expect(assets[2]).toEqual(resolveSubjects({nodes:[{id:'n',label:'Catalog',role:'Search engine'}],edges:[]})[0].asset);
  expect(assets.slice(3)).toEqual([undefined,undefined]);
  expect(()=>resolveSubjects({nodes:[{id:'n',label:'A',role:'SomeRedis'}],edges:[]})).toThrow('symbol role');
});
