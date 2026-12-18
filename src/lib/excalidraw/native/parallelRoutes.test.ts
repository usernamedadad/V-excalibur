import {expect,it} from 'vitest';
import {orthogonalSearch} from './orthogonalSearch';
import {parallelRoutes} from './routingCandidates';
import {connectorConflict} from './connectorConflicts';
import type {Point} from './pathGeometry';

it('keeps contacts and terminal direction while moving a shared middle run',()=>{
  const path:Point[]=[[0,0],[50,0],[50,120],[100,120]];
  const lanes=parallelRoutes(path);
  expect(lanes.length).toBeGreaterThan(0);
  for(const [a,b,c,d] of lanes){
    expect([a,d]).toEqual([path[0],path[3]]);
    expect(b[0]).toBe(c[0]);
    expect(b[0]).toBeGreaterThan(0);
    expect(c[0]).toBeLessThan(100);
  }
  expect(parallelRoutes([[0,0],[0,80]])).toEqual([]);
});
it('uses the free side of a blocker instead of following an occupied lane',()=>{
  const box={x:20,y:-20,right:180,bottom:40};
  const busy:Point[]=[[0,-20],[200,-20]];
  const original=orthogonalSearch([0,0],[200,0],[box],320,0)!;
  const clear=orthogonalSearch([0,0],[200,0],[box],320,0,[busy])!;
  expect(connectorConflict(original,busy)).toBeGreaterThan(0);
  expect(connectorConflict(clear,busy)).toBe(0);
  expect(orthogonalSearch([0,0],[200,0],[box],230,0,[busy])).toBeUndefined();
});