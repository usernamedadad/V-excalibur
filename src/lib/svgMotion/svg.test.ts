import {afterEach,expect,it,vi} from 'vitest';
import {parseHTML} from 'linkedom';
import {motionObject,motionParticles,relativePath,svgNode} from './svg';

afterEach(()=>vi.unstubAllGlobals());
it('generates portable native SVG path, scale and opacity animation without executable attributes',()=>{
  const {document}=parseHTML('<html/>');vi.stubGlobal('document',document);
  const object=svgNode('rect',{width:20,height:20});
  const motion=motionObject(object,[10,10],[{type:'path',pathId:'e',duration:1000},
    {type:'scale',from:1,to:1.2,duration:2000},{type:'opacity',from:.5,to:1,duration:1200}],{points:[[40,50],[140,50]]});
  expect(motion.querySelector('animateMotion')?.getAttribute('path')).toBe('M0,0 L100,0');
  expect(motion.querySelector('animateTransform')?.getAttribute('type')).toBe('scale');
  expect(motion.querySelector('animate')?.getAttribute('attributeName')).toBe('opacity');
  expect(motion.outerHTML).not.toMatch(/script|onbegin|href/i);
});
it('emits bounded particles without external paint references',()=>{
  const {document}=parseHTML('<html/>');vi.stubGlobal('document',document);
  const svg=svgNode('svg'),object=svgNode('rect',{x:50,y:80,width:20,height:30});
  svg.append(motionObject(object,[60,95],[{type:'scale',from:1,to:1.2,duration:1000}]));
  svg.append(motionParticles({points:[[0,0],[100,50]]},[{type:'path',pathId:'p',duration:1000,particles:3}],'url(https://example.test/x)'));
  expect(svg.querySelectorAll('animateMotion')).toHaveLength(3);
  expect(svg.outerHTML).not.toContain('https:');
  expect(object.getAttribute('x')).toBe('50');
  expect(()=>relativePath({points:[[0,0],[NaN,1]]})).toThrow();
});
