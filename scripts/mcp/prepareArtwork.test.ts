import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { prepareArtwork } from './prepareArtwork';

const icon = {id:'icon', type:'library', name:'Amazon S3', x:15, y:30, width:80, height:80};
const box = {id:'box', type:'rectangle', x:240, y:20, width:180, height:100};
test('named assets resolve inline, explicit IDs win and unknown names stay editable', () => {
  const { shapes, unmatchedArtwork } = prepareArtwork('Storage', [
    icon, {...icon, id:'other', name:'Another service', libraryItemId:'lib-system-symbols-13'},
    {...icon, id:'custom', name:'Unlisted Nimbus Box'},
  ]);
  assert.match(shapes[0].libraryItemId!, /^lib-aws-architecture-/);
  assert.equal(shapes[1].libraryItemId,'lib-system-symbols-13');
  assert.equal(shapes[2].label?.text,'Unlisted Nimbus Box');
  assert.deepEqual(unmatchedArtwork,['custom']);
  assert.equal(Object.hasOwn(icon,'libraryItemId'),false);
});
test('web captions, cards and native frames expand once, without editing coordinates', () => {
  const {shapes} = prepareArtwork('Connection', [
    {...icon,label:{text:'Files'}}, {...box,cardContent:{title:'Service',body:'Handles events'}},
    {type:'arrow',id:'a',text:'read',strokeColorLabel:'#123456',connection:{start:{id:'icon'},end:{id:'box'}}},
    {type:'frame',id:'region',x:0,y:0,width:300,height:200},
    {...box,id:'member',frameId:'region'},
  ]);
  const byId=new Map(shapes.map(e=>[e.id,e]));
  assert.equal(byId.get('icon__caption')?.text,'Files');
  assert.equal(byId.get('box__card_title')?.text,'Service');
  assert.equal(byId.get('a')?.label?.strokeColor,'#123456');
  assert.deepEqual(byId.get('region')?.children,['member']);
  assert.equal(byId.get('member')?.x,box.x);
  assert.throws(()=>prepareArtwork('Collision',[{...icon,label:{text:'Files'}},{...box,id:'icon__caption'}]), /Duplicate/);
  assert.throws(()=>prepareArtwork('Conflict',[{...box, label:{text:'x',strokeColor:'#333333'},strokeColorLabel:'#ffffff'}]));
});
