import { expect, it } from "vitest";
import { NativeSceneDecoder } from "./sceneStream";
import { NativeDesign } from "./design";
import { recordSchema, type NativeRecord } from "./protocol";

const card = { id: "box", type: "rectangle", x: 20, y: 40, width: 200, height: 100,
  label: { text: '中文\n引号 " 与括号 [ ] } 及反斜线 \\' }, groupIds: ["region"] };
const scene = { note: "阅读说明", title: "知识结构", removeIds: [], elements: [card] };
it.each(['json',''])('streams a single %s code fence without changing labels or weakening scene validation',language=>{
  const decoder=new NativeSceneDecoder(true),records:NativeRecord[]=[];
  const content=JSON.stringify({...scene,action:'create',elements:[{...card,label:{text:'literal ``` and 中文'}}]});
  const fenced=`\ufeff\n\x60\x60\x60${language}\n${content}\n\x60\x60\x60\n`;
  for(const character of fenced)records.push(...decoder.feed(character));
  records.push(...decoder.feed('',true));
  expect(records.filter(record=>record.type==='finish')).toHaveLength(1);
  expect(records.flatMap(record=>record.type==='upsert'?record.elements:[])[0].label?.text).toBe('literal ``` and 中文');
  for(const invalid of [content.slice(0,-1),content+' extra'])
    expect(()=>new NativeSceneDecoder(true).feed(`\x60\x60\x60json\n${invalid}\n\x60\x60\x60`,true)).toThrow();
});
it('keeps a valid library item and a standalone labelled card when the model adds an inapplicable layout hint', () => {
  const icon = { id: 'registry-icon', type: 'library', libraryItemId: 'stock', x: 30, y: 40, width: 40, height: 48 };
  const elements = [{ ...icon, contentLayout: 'icon-left' }, { ...card, contentLayout: 'icon-top', children: [] }];
  const records = new NativeSceneDecoder().feed(JSON.stringify({ ...scene, elements }), true);
  const drawn = records.flatMap(record => record.type === 'upsert' ? record.elements : []);
  expect(drawn[0]).toEqual(icon);
  expect(drawn[1]).toEqual({ ...card, children: [] });
});

it('names a malformed composite and retains the valid prefix from that same chunk', () => {
  const decoder = new NativeSceneDecoder(true);
  const invalid = { ...card, id: 'mq-bar', cardContent: { title: '消息队列' } };
  const value = { action: 'create', note: '图', title: '图', elements: [card, invalid] };
  expect(() => decoder.feed(JSON.stringify(value), true)).toThrow(/mq-bar.*cardContent/);
  const accepted = decoder.drainAcceptedRecords().flatMap(record => record.type === 'upsert' ? record.elements.map(e => e.id) : []);
  expect(accepted).toEqual(['box']);
  expect(decoder.drainAcceptedRecords()).toEqual([]);
});

it.each([true,false])('treats replacements only within known unsaved draft IDs, for either field order %s',removeFirst=>{
 const base=[{...card,label:undefined},{id:'obsolete',type:'text',text:'obsolete',x:0,y:0}];
 const change={...card,label:{text:'修正后的文字'}};
 const payload={action:'edit',note:'局部修正',title:'图',...(removeFirst?{removeIds:['box','obsolete'],elements:[change]}:{elements:[change],removeIds:['box','obsolete']})};
 const decoder=new NativeSceneDecoder(true,new Set(['box','obsolete'])),records:NativeRecord[]=[];
 for(const c of JSON.stringify(payload))records.push(...decoder.feed(c));
 records.push(...decoder.feed('',true));
 const design=new NativeDesign(base);records.forEach(r=>design.accept(r));design.assertComplete();
 expect(design.changes.get('box')).toEqual(change);expect(design.removed.has('box')).toBe(false);expect(design.removed.has('obsolete')).toBe(true);
 expect(()=>new NativeSceneDecoder(true).feed(JSON.stringify(payload),true)).toThrow('同时更新和删除');
 expect(()=>new NativeSceneDecoder(true,new Set(['obsolete'])).feed(JSON.stringify(payload),true)).toThrow('同时更新和删除');
});

it("previews complete elements across every character boundary but finishes only at EOF", () => {
  const decoder = new NativeSceneDecoder();
  const records: NativeRecord[] = [];
  for (const char of JSON.stringify(scene)) records.push(...decoder.feed(char));
  expect(records).toEqual([{ type: "note", text: scene.note }, { type: "upsert", elements: [card] }]);
  expect(decoder.feed("", true)).toEqual([{ type: "finish", title: scene.title }]);
  expect(() => decoder.feed(" ")).toThrow("结束后");
});
it("supports pretty JSON, arbitrary field order, future references and bounded removals", () => {
  const decoder = new NativeSceneDecoder();
  const arrow = { id: "edge", type: "arrow", x: 0, y: 0, width: 40, end: { id: "box" } };
  const design = new NativeDesign([{ id: "old", type: "text", text: "旧" }]);
  decoder.feed(JSON.stringify({ elements: [arrow, card], removeIds: ["old"], title: "图", note: "说明" }, null, 2), true)
    .forEach(record => design.accept(record));
  expect(() => design.assertComplete()).not.toThrow();
  expect(design.removed.has("old")).toBe(true);
});
it.each([
  JSON.stringify(scene).slice(0, -1),
  JSON.stringify(scene) + "garbage",
  JSON.stringify(scene).replace('"note":', '"unknown":'),
  '{"note":"a","note":"b","title":"c","elements":[]}',
  '{"note":"a","title":"c","elements":[],}',
  '{"note":"a","title":"c","elements":[{},]}',
  JSON.stringify({ ...scene, elements: [card, card] }),
  JSON.stringify({ ...scene, removeIds: ["box"] }),
  JSON.stringify({ ...scene, removeIds: ["old", "old"] }),
  JSON.stringify({ ...scene, elements: [{ ...card, width: -1 }] }),
  JSON.stringify({ ...scene, elements: [{ ...card, svg: "<svg/>" }] }),
])("rejects malformed, truncated or inconsistent scene without a finish: %s", input => {
  const decoder = new NativeSceneDecoder();
  expect(() => decoder.feed(input, true)).toThrow();
});
it("does not interpret strings containing protocol-looking text as instructions", () => {
  const decoder = new NativeSceneDecoder();
  const element = { ...card, label: { text: '{"elements":[{}],"removeIds":["victim"]}' } };
  expect(decoder.feed(JSON.stringify({ ...scene, elements: [element] }), true))
    .toEqual([{ type: "note", text: scene.note }, { type: "upsert", elements: [element] }, { type: "finish", title: scene.title }]);
});
it("accepts official hand-drawn font and vertical alignment on bound labels", () => {
  const element = { ...card, label: { text: "手绘标签", fontFamily: 5, verticalAlign: "middle" } };
  expect(new NativeSceneDecoder().feed(JSON.stringify({ ...scene, elements: [element] }), true))
    .toContainEqual({ type: "upsert", elements: [element] });
});

it("streams only actual note characters, buffering split escapes and emoji before the note is complete", () => {
  const decoder = new NativeSceneDecoder();
  const note = '中文\n引号 " 反斜线 \\ 和 😀';
  const json = JSON.stringify({ ...scene, note }).replace("😀", "\\ud83d\\ude00");
  const previews: string[] = [];
  let text = "";
  let noteCompleted = false;
  for (const char of json) {
    const records = decoder.feed(char);
    text += decoder.drainNoteDelta();
    if (!noteCompleted && text) previews.push(text);
    noteCompleted ||= records.some(record => record.type === "note");
  }
  expect(text).toBe(note);
  expect(previews).toContain("中");
  expect(previews.every(prefix => note.startsWith(prefix) && !/[\uD800-\uDBFF]$/.test(prefix))).toBe(true);
  expect(decoder.drainNoteDelta()).toBe("");
  expect(decoder.feed("", true).at(-1)?.type).toBe("finish");
});

it("an incomplete streamed note never becomes a complete design", () => {
  const decoder = new NativeSceneDecoder();
  expect(decoder.feed('{"note":"这是真实但未完成的说明')).toEqual([]);
  expect(decoder.drainNoteDelta()).toBe("这是真实但未完成的说明");
  expect(() => decoder.feed("", true)).toThrow("不完整");
});

it("allows an explicitly unbound connector end without inventing a target", () => {
  const arrow = { id: "edge", type: "arrow", x: 0, y: 0, width: 40, start: null, end: { id: "box" } };
  const records = new NativeSceneDecoder().feed(JSON.stringify({ ...scene, elements: [card, arrow] }), true);
  const design = new NativeDesign();
  records.forEach(record => design.accept(record));
  expect(() => design.assertComplete()).not.toThrow();
  expect(design.changes.get("edge")?.start).toBeNull();
});

it("preserves the official bound-label color instead of rejecting a valid style", () => {
  const colored = { ...card, label: { text: "区域标题", strokeColor: "#1971c2", fontFamily: 5 } };
  expect(new NativeSceneDecoder().feed(JSON.stringify({ ...scene, elements: [colored] }), true))
    .toContainEqual({ type: "upsert", elements: [colored] });
});

it('normalizes an unambiguous label on free text but refuses missing or conflicting content', () => {
  const text = {id:'caption',type:'text',x:0,y:0,label:{text:'实际标题',fontSize:20}};
  const output = new NativeSceneDecoder().feed(JSON.stringify({...scene,elements:[text]}),true);
  expect(output).toContainEqual({type:'upsert',elements:[{id:'caption',type:'text',x:0,y:0,text:'实际标题',fontSize:20}]});
  expect(() => new NativeSceneDecoder().feed(JSON.stringify({...scene,elements:[{...text,label:undefined}]}),true)).toThrow('文字元素缺少内容');
});

it('holds scene changes until a valid action arrives, regardless of JSON property order', () => {
  expect(() => new NativeSceneDecoder(true).feed(JSON.stringify(scene),true)).toThrow();
  expect(new NativeSceneDecoder(true).feed(JSON.stringify({action:'replace',...scene}),true)[0]).toEqual({type:'action',action:'replace'});
  const decoder=new NativeSceneDecoder(true);
  const prefix=JSON.stringify(scene).slice(0,-1);
  const pending=decoder.feed(prefix);
  expect(pending.some(record=>record.type==='upsert'||record.type==='remove')).toBe(false);
  const released=decoder.feed(',"action":"replace"}',true);
  expect(released[0]).toEqual({type:'action',action:'replace'});
  expect(released.some(record=>record.type==='upsert')).toBe(true);
  expect(()=>new NativeSceneDecoder(true).feed('{"action":"create","action":"replace"}',true)).toThrow();
});

it('streams a misplaced corridor through the same strict contract as final scene validation', () => {
  const connection = { start: { id: 'a', side: 'right' }, end: { id: 'b', side: 'right' } };
  const channels = [{ axis: 'x', side: 'max', of: ['panel'], gap: 32 }];
  const input = JSON.stringify({ action: 'create', ...scene, elements: [
    { id: 'edge', type: 'arrow', x: 0, y: 0, connection, channels },
  ] });
  const decoder = new NativeSceneDecoder(true), streamed: NativeRecord[] = [];
  for (const character of input) streamed.push(...decoder.feed(character));
  streamed.push(...decoder.feed('', true));
  const complete = new NativeSceneDecoder(true).feed(input, true);
  expect(streamed).toEqual(complete);
  expect(streamed).toContainEqual({ type: 'upsert', elements: [
    { id: 'edge', type: 'arrow', x: 0, y: 0, connection: { ...connection, channels } },
  ] });
  streamed.forEach(record => expect(() => recordSchema.parse(record)).not.toThrow());
});

it.each([1, 2, 3, 6, 8])('normalizes generated font ID %s and bounded styles throughout streaming and final validation', fontFamily => {
  const elements = [
    { id: 'txt-la', type: 'text', x: 10, y: 20, text: '保留正文', fontFamily, strokeWidth: 8, roughness: 9, opacity: 120 },
    { ...card, label: { text: '保留标签', fontFamily }, strokeWidth: 0, roughness: -1, opacity: -5 },
    { id: 'caption', type: 'text', x: 40, y: 80, label: { text: '保留标题', fontFamily } },
  ];
  const decoder = new NativeSceneDecoder(true);
  const records: NativeRecord[] = [];
  for (const char of JSON.stringify({ action: 'create', ...scene, elements })) records.push(...decoder.feed(char));
  records.push(...decoder.feed('', true));
  const parsed = records.map(record => recordSchema.parse(record));
  const output = parsed.flatMap(record => record.type === 'upsert' ? record.elements : []);
  expect(output[0]).toMatchObject({ id: 'txt-la', text: '保留正文', x: 10, y: 20, fontFamily: 5, strokeWidth: 6, roughness: 3, opacity: 100 });
  expect(output[1]).toMatchObject({ label: { text: '保留标签', fontFamily: 5 }, strokeWidth: 0.5, roughness: 0, opacity: 0 });
  expect(output[2]).toMatchObject({ text: '保留标题', x: 40, y: 80, fontFamily: 5 });
  expect(parsed.at(-1)?.type).toBe('finish');
});

it.each([{ fontFamily: 'Arial' }, { fontFamily: -1 }, { strokeWidth: '8' }, { opacity: '100' }])(
  'still rejects ambiguous or invalid style types: %j', style => {
    expect(() => new NativeSceneDecoder().feed(JSON.stringify({ ...scene, elements: [{ ...card, ...style }] }), true)).toThrow('模型元素格式无效');
  },
);
it('normalizes caption fields consistently across fresh preview and final validation', () => {
  const elements = [
    {...card, strokeColor:'#112233', strokeColorLabel:'#ffffff'},
    {...card, id:'other', x:400},
    {type:'arrow', id:'link', x:0, y:0, connection:{start:{id:'box'}, end:{id:'other'}},
      text:'Send', fontSize:14, strokeColorLabel:'#445566'},
  ];
  const wire = JSON.stringify({...scene, action:'create', elements});
  const decoder = new NativeSceneDecoder(true, new Set(), true);
  const records = [...wire].flatMap(c => decoder.feed(c)).concat(decoder.feed('', true));
  const shapes = records.flatMap(r => r.type === 'upsert' ? r.elements : []);
  expect(shapes.find(e => e.id === 'box')).toMatchObject({strokeColor:'#112233', label:{...card.label, strokeColor:'#ffffff'}});
  expect(shapes.find(e => e.id === 'link')?.label).toMatchObject({text:'Send', fontSize:14, strokeColor:'#445566'});
  expect(() => new NativeSceneDecoder(true).feed(wire, true)).toThrow();
});

it('keeps conflicting captions and unrelated fields invalid on fresh drawings', () => {
  const arrow = {type:'arrow', id:'link', x:0, y:0, connection:{start:{id:'box'}, end:{id:'other'}}, text:'send'};
  for (const invalid of [
    {...card, strokeColorLabel:'#ffffff', label:{text:'test', strokeColor:'#000000'}},
    {...card, label:undefined, strokeColorLabel:'#ffffff'},
    {...card, strokeColorLabel:'#ffffff', unknownField:true},
    {...arrow, label:{text:'receive'}},
    {...arrow, points:[[0,0],[20,20]]},
  ]) {
    const wire = JSON.stringify({...scene, action:'create', elements:[invalid]});
    expect(() => new NativeSceneDecoder(true, new Set(), true).feed(wire, true)).toThrow();
  }
});

it.each([true,false])('decodes removal-only scene envelopes with or without explicit empty elements=%s',elementsField=>{
  const body={action:'edit',note:'Remove A',title:'Edited',removeIds:['a','b'],...(elementsField?{elements:[]}: {})};
  const decoder=new NativeSceneDecoder(true),records:NativeRecord[]=[];
  for(const c of JSON.stringify(body))records.push(...decoder.feed(c));
  records.push(...decoder.feed('',true));
  expect(records).toEqual([{type:'action',action:'edit'},{type:'note',text:'Remove A'},
    {type:'remove',ids:['a','b']},{type:'finish',title:'Edited'}]);
});

it('keeps omitted elements restricted to an explicit removal-only edit (not NDJSON or a blank scene)',()=>{
 const base={note:'fixture',title:'fixture'};
 for(const envelope of [
   {...base,action:'create',removeIds:['a']},{...base,action:'replace',removeIds:['a']},
   {...base,action:'edit',removeIds:[]},{...base,removeIds:['a']},{...base,action:'edit'},
   {...base,action:'edit',removeIds:['a'],elements:null}])
  expect(()=>new NativeSceneDecoder(true).feed(JSON.stringify(envelope),true)).toThrow();
 expect(()=>new NativeSceneDecoder(true,new Set(),true).feed(JSON.stringify({...base,action:'edit',removeIds:['a']}),true)).toThrow();
 expect(()=>new NativeSceneDecoder(true).feed('{"type":"action","action":"edit"}\n{"type":"remove","ids":["a"]}\n{"type":"finish","title":"Edited"}',true)).toThrow();
});
