import {expect,it,vi} from 'vitest';
import {fitNativeTextFrames} from './textFrames';
import type {NativeSkeleton} from './protocol';

const source:NativeSkeleton={id:'paragraph',type:'text',x:20,y:30,width:120,height:120,text:'完整的一段解释文字',fontSize:20};
const text={id:'paragraph',type:'text',x:20,y:30,width:220,height:25,text:source.text,originalText:source.text,
  fontSize:20,fontFamily:5,lineHeight:1.25,strokeColor:'#333',groupIds:['note']};
const wrapped={...text,width:120,height:50,text:'完整的一段\n解释文字',autoResize:false};
it('fits a declared paragraph via the official measurement callback without moving, shrinking fonts or losing content',()=>{
  const before=structuredClone(text),measure=vi.fn(()=>wrapped),cache=new Map();
  const [result]=fitNativeTextFrames([text],[source],measure,cache);
  expect(result).toEqual(wrapped);expect(result.originalText).toBe(source.text);expect(text).toEqual(before);
  fitNativeTextFrames([text],[source],measure,cache);expect(measure).toHaveBeenCalledTimes(1);
});
it('preserves original text rather than truncating or expanding beyond an insufficient declared height',()=>{
  const result=fitNativeTextFrames([text],[source],()=>({...wrapped,height:140}));expect(result[0]).toBe(text);
  expect(fitNativeTextFrames([text],[source],()=>({...wrapped,text:'丢了文字'}))[0]).toBe(text);
});
it('preserves single-line boxes, centered titles, rotated lettering and native bound labels',()=>{
  const measure=vi.fn(()=>wrapped);
  for(const declared of [{...source,height:25},{...source,textAlign:'center' as const},{...source,width:undefined}]) {
    expect(fitNativeTextFrames([text],[declared],measure)[0]).toBe(text);
  }
  for(const element of [{...text,angle:.1},{...text,containerId:'card'}])expect(fitNativeTextFrames([element],[source],measure)[0]).toBe(element);
  expect(measure).not.toHaveBeenCalled();
});

it('wraps a multiline paragraph inside its declared owner even without an authored text width', () => {
  const paragraph = { ...text, text: '第一条解释很长\n第二条也需要排版\n第三条不能超出边框', originalText: '第一条解释很长\n第二条也需要排版\n第三条不能超出边框', width: 800 };
  const card = { id: 'card', type: 'rectangle', x: 0, y: 0, width: 180, height: 240 };
  const source = { id: 'paragraph', type: 'text' as const, x: 20, y: 30, text: paragraph.text, fontSize: 20 };
  const declarations = [source, { ...card, type: 'rectangle' as const, children: ['paragraph'] }];
  const measure = vi.fn(candidate => ({ ...candidate, width: 140, height: 150, text: paragraph.text, autoResize: false }));
  const [result] = fitNativeTextFrames([paragraph, card], declarations, measure);
  expect(result).toMatchObject({ width: 140, height: 150, fontSize: 20, text: paragraph.text });
  expect(measure.mock.calls[0][0].width).toBe(140);
  expect(Number(result.x) + Number(result.width)).toBeLessThan(card.x + card.width);
});

it('uses a clear subject group or a compact enclosing box without wrapping unrelated free text', () => {
  const paragraph = { ...text, text: '很长的第一行\n很长的第二行', originalText: '很长的第一行\n很长的第二行', width: 800 };
  const card = { id: 'card', type: 'rectangle' as const, x: 0, y: 0, width: 180, height: 240, groupIds: ['note'] };
  const source = { id: 'paragraph', type: 'text' as const, x: 20, y: 30, text: paragraph.text, fontSize: 20 };
  const measure = vi.fn(candidate => ({ ...candidate, width: 140, height: 100, text: paragraph.text, autoResize: false }));
  expect(fitNativeTextFrames([paragraph, card], [source], measure)[0].width).toBe(140);
  expect(fitNativeTextFrames([{ ...paragraph, groupIds: [] }, { ...card, groupIds: [] }], [source], measure)[0].width).toBe(140);
  expect(fitNativeTextFrames([{ ...paragraph, x: 300 }, card], [source], measure)[0].width).toBe(800);
});

it('reclaims clear space above a caption only inside its explicit panel',()=>{
  const panel={id:'panel',type:'rectangle' as const,x:0,y:0,width:160,height:150,children:['diagram','paragraph']};
  const diagram={id:'diagram',type:'rectangle' as const,x:20,y:10,width:90,height:48};
  const caption={...text,y:90};
  const declarations=[panel,diagram,{...source,y:90,height:52}];
  const measure=()=>({...wrapped,height:75});
  const [result]=fitNativeTextFrames([caption,panel,diagram],declarations,measure);
  expect(result).toMatchObject({y:67,height:75,width:120});
  expect(fitNativeTextFrames([caption,panel,{...diagram,height:75}],declarations,measure)[0]).toBe(caption);
});

it('wraps a width-only caption within available space without pushing the next row', () => {
  const card = {id:'panel',type:'rectangle' as const,x:0,y:0,width:160,height:180,children:['paragraph','button']};
  const button = {id:'button',type:'rectangle' as const,x:12,y:90,width:130,height:32};
  const caption = {...source,height:undefined};
  const fit = (y: number) => fitNativeTextFrames([text,card,{...button,y}], [caption,card,button], () => wrapped)[0];
  expect(fit(90)).toEqual(wrapped);
  expect(fit(65)).toBe(text);
  expect(fitNativeTextFrames([text],[caption],()=>wrapped)[0]).toBe(text);
});

it('wraps aligned columns without an owner only where the next row leaves space', () => {
  const caption = {...source,height:undefined};
  const peer = {...caption,id:'peer',x:200};
  const row = [caption,peer];
  expect(fitNativeTextFrames([text,peer],row,()=>wrapped)[0]).toEqual(wrapped);
  const obstacle = {...text,id:'below',y:62};
  expect(fitNativeTextFrames([text,peer,obstacle],row,()=>wrapped)[0]).toBe(text);
});

it.each([['center',-30],['right',-80]] as const)('restores the %s anchor after wrapping in a panel', (textAlign,x) => {
  const card = {id:'panel',type:'rectangle' as const,x:0,y:0,width:160,height:180,children:['paragraph']};
  const [fitted] = fitNativeTextFrames([{...text,x,textAlign},card],[{...source,textAlign},card],()=>wrapped);
  expect(fitted).toMatchObject({x:20,y:30,width:120,height:50,textAlign});
});

it('ignores grouped illustration parts above the text when resolving its panel', () => {
  const panel = {id:'panel',type:'rectangle' as const,x:0,y:0,width:160,height:180,groupIds:['note']};
  const art = {...panel,id:'art',x:50,y:5,width:60,height:60};
  const [fitted] = fitNativeTextFrames([{...text,y:80},panel,art],[{...source,y:80,height:undefined},panel,art],()=>wrapped);
  expect(fitted).toMatchObject({x:20,y:80,width:120,height:50});
});
