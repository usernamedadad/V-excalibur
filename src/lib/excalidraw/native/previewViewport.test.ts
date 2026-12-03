import {expect,it} from 'vitest';
import {previewFitsViewport} from './previewViewport';
const viewport={width:1000,height:800,scrollX:0,scrollY:0,zoom:{value:1}};
it('keeps the camera still while new strokes remain visible, and reframes unseen additions',()=>{
 expect(previewFitsViewport([100,100,400,300],viewport)).toBe(true);
 expect(previewFitsViewport([100,100,400,1100],viewport)).toBe(false);
 expect(previewFitsViewport([-100,100,400,300],viewport)).toBe(false);
});
it('uses pan and zoom rather than comparing scene bounds with unscaled screen pixels',()=>{
 const moved={...viewport,scrollX:100,scrollY:50,zoom:{value:.5}};
 expect(previewFitsViewport([0,100,1500,1200],moved)).toBe(true);
 expect(previewFitsViewport([0,100,2000,1200],moved)).toBe(false);
});
