import {expect,it} from 'vitest';
import {coordinateArrowLabels} from './coordinateArrowLabels';
import {detachSideArrowCaptions} from './sideArrowCaptions';
import {crossesBox,pathPoints} from './pathGeometry';
import type {SceneElement} from './design';

it('keeps a caption wider than a short free connector readable without hiding its arrow',()=>{
  const arrow:SceneElement={id:'edge',type:'arrow',x:0,y:0,points:[[0,0],[60,0]],boundElements:[{id:'caption',type:'text'}]};
  const text:SceneElement={id:'caption',type:'text',x:-10,y:-20,width:80,height:40,containerId:'edge',text:'文档解析\n与分块'};
  const ids=new Set(['edge']),result=detachSideArrowCaptions(coordinateArrowLabels([arrow,text],ids),ids);
  const caption=result.find(e=>e.id==='caption')!,points=pathPoints(arrow)!;
  expect(caption.containerId).toBeNull();
  expect(crossesBox(points[0],points[1],{x:Number(caption.x),y:Number(caption.y),
    right:Number(caption.x)+80,bottom:Number(caption.y)+40})).toBe(false);
  expect(caption.customData).toMatchObject({autoFlowConnectorCaption:{arrowId:'edge'}});
  expect(result[0].points).toEqual(arrow.points);
});
