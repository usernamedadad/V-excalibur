import {expect,it} from 'vitest';
import {orthogonalSearch} from './orthogonalSearch';
import {crossesBox,length} from './pathGeometry';

it('finds a short corridor around staggered obstacles that needs several bends',()=>{
  const boxes=[{x:80,y:-1000,right:130,bottom:50},{x:190,y:0,right:240,bottom:1000},
    {x:300,y:-1000,right:350,bottom:50}];
  const route=orthogonalSearch([0,0],[430,0],boxes,700)!;
  expect(route[0]).toEqual([0,0]);expect(route.at(-1)).toEqual([430,0]);
  expect(length(route)).toBeLessThanOrEqual(700);
  expect(route.slice(1).every((b,i)=>boxes.every(box=>!crossesBox(route[i],b,box)))).toBe(true);
});
it('leaves impossible paths unresolved rather than moving endpoints or crossing a subject',()=>{
  expect(orthogonalSearch([0,0],[200,0],[{x:50,y:-1000,right:150,bottom:1000}],250)).toBeUndefined();
  expect(orthogonalSearch([0,0],[200,0],[{x:-5,y:-5,right:5,bottom:5}],500)).toBeUndefined();
});
