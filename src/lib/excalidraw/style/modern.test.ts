import { describe, expect, it } from 'vitest';
import { applySceneStyle } from './apply';
import { applySceneAppearance } from './appearance';
import { modernTextColor, modernTypography } from './modern';
import { unstyleElements, type StyleElement } from './metadata';

const card = (id = 'card'): StyleElement => ({ id, type: 'rectangle', x: 0, y: 0, width: 200, height: 120,
  strokeColor: '#1971c2', backgroundColor: '#d0ebff', roundness: null, fillStyle: 'solid', roughness: 1, strokeWidth: 2 });
const label = (): StyleElement => ({ id: 'label', type: 'text', x: 20, y: 30, width: 120, height: 25,
  text: '业务节点', fontFamily: 5, fontSize: 20, lineHeight: 1.25, containerId: 'card', strokeColor: '#1e1e1e' });

describe('modern card appearance', () => {
  it('keeps a coloured borderless lane visible as its node count increases', () => {
    const lane = { ...card('lane'), x: 0, y: 0, width: 900, height: 300,
      strokeColor: 'transparent', backgroundColor: '#edf7f3' };
    for (const count of [2, 3, 4]) {
      const nodes = Array.from({ length: count }, (_, index) => ({ ...card(`node-${index}`),
        x: 20 + index * 210, y: 80, width: 180, height: 120 }));
      const styled = applySceneStyle([lane, ...nodes], 'modern');
      expect(styled[0].backgroundColor).not.toBe('#ffffff');
      expect(styled[0].backgroundColor).not.toBe('transparent');
      expect(unstyleElements(styled)[0]).toMatchObject(lane);
    }
  });
  it('retains distinct pale lane colour families in the modern palette', () => {
    const lane = (id:string,x:number,color:string) => ({ ...card(id), x, y:0, width:420, height:300,
      strokeColor:'transparent', backgroundColor:color });
    const nodes = [20,220,520,720].map((x,index)=>({ ...card(`node-${index}`), x,y:80,width:160,height:100 }));
    const result=applySceneStyle([lane('blue',0,'#edf5fa'),lane('green',500,'#edf7f3'),...nodes],'modern');
    expect(result[0].backgroundColor).not.toBe(result[1].backgroundColor);
  });
  it('uses flat filled cards, readable text and restores fonts/corners after JSON save', () => {
    const original = [card(), label()];
    const styled = applySceneStyle(original, 'modern');
    expect(styled[0]).toMatchObject({ backgroundColor: '#315fe8', strokeColor: 'transparent', roughness: 0, roundness: { type: 3 } });
    expect(styled[1]).toMatchObject({ strokeColor: '#ffffff', fontFamily: 2 });
    const restored = unstyleElements(JSON.parse(JSON.stringify(styled)));
    expect(restored[0]).toMatchObject({ roundness: null, strokeColor: '#1971c2' });
    expect(restored[1]).toMatchObject({ fontFamily: 5, fontSize: 20, text: '业务节点', width: 120, height: 25 });
  });
  it('keeps explicit corner selection and its restoration independent of style', () => {
    const styled = applySceneAppearance([card(), label()], 'modern', 'square');
    expect(styled[0].roundness).toBeNull();
    const original = applySceneAppearance(styled, 'original', 'original');
    expect(original[0].roundness).toBeNull();
    expect(original[1].fontFamily).toBe(5);
  });
  it('fits longer sans glyphs inside their existing frame without changing the text', () => {
    const measured = modernTypography(label(), () => 240);
    expect(measured).toEqual({ fontFamily: 2, fontSize: 10 });
    expect(modernTextColor('#fff0d5')).toBe('#131c38');
    expect(modernTextColor('#315fe8')).toBe('#ffffff');
  });
  it('keeps manual font and corner edits when restoring the previous appearance', () => {
    const styled = applySceneStyle([card(), label()], 'modern').map(e => e.type === 'text'
      ? { ...e, fontFamily: 6 } : { ...e, roundness: { type: 3, value: 4 } });
    const restored = unstyleElements(JSON.parse(JSON.stringify(styled)));
    expect(restored[0].roundness).toEqual({ type: 3, value: 4 });
    expect(restored[1].fontFamily).toBe(6);
  });
  it('keeps protected artwork intact and places it on a light card', () => {
    const icon = { ...card('icon'), x: 10, y: 10, width: 30, height: 30, groupIds: ['person__instance'] };
    const result = applySceneStyle([card(), icon, label()], 'modern');
    expect(result[0].backgroundColor).toBe('#dfe8ff');
    expect(result[1]).toEqual(icon);
    expect(result[2].strokeColor).toBe('#131c38');
  });
});
