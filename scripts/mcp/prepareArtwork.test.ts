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

test('repairs only unreferenced authored duplicates deterministically, keeping every element',()=>{
  const text={id:'box',type:'text',text:'box',x:300,y:80,fontSize:20};
  const input=[box,text,{...box,id:'box__dup_2',x:700}];
  const copy=structuredClone(input);
  const a=prepareArtwork('Independent art',input),b=prepareArtwork('Independent art',input);
  assert.deepEqual(input,copy);
  assert.deepEqual(a,b);
  assert.deepEqual(a.shapes.map(s=>s.id),['box','box__dup_3','box__dup_2']);
  assert.deepEqual(a.idRepairs,[{inputIndex:1,originalId:'box',repairedId:'box__dup_3',shapeIds:['box__dup_3']}]);
  assert.equal(a.shapes[1].text,'box');
  assert.equal(a.shapes[1].x,text.x);
  assert.throws(()=>prepareArtwork('Strict edit',input,{repairDuplicateIds:false}),{code:'duplicate-id'});
});

test('refuses all ambiguous repeated targets, including generated children and route channels',()=>{
  const candidate=[box,{...box,x:500}, {...box,id:'unique',x:1000}];
  const matches=(error:unknown)=> {
    assert.equal((error as {code:string}).code,'ambiguous-duplicate-id');
    return true;
  };
  assert.throws(()=>prepareArtwork('Arrow',[...candidate,{id:'a',type:'arrow',connection:{start:{id:'box'},end:{id:'unique'}}}]),matches);
  assert.throws(()=>prepareArtwork('Frame',[...candidate,{id:'frame',type:'frame',x:0,y:0,width:1400,height:500,children:['box']}]),matches);
  assert.throws(()=>prepareArtwork('Channel',[...candidate,{...box,id:'unique2',x:1300},
    {id:'a',type:'arrow',connection:{start:{id:'unique'},end:{id:'unique2'},channels:[{axis:'x',side:'max',gap:40,of:['box']}]}}]),matches);
  assert.throws(()=>prepareArtwork('Motion',[...candidate,{...box,id:'b',motion:[{type:'path',pathId:'box',duration:1000}]}]),matches);
  assert.throws(()=>prepareArtwork('Caption',[
    {...icon,label:{text:'A'}},{...icon,x:240,label:{text:'B'}},
    {...box,id:'unique'},{id:'a',type:'arrow',connection:{start:{id:'icon__caption'},end:{id:'unique'}}}
  ]),matches);
});

test('duplicate independent labeled artwork expands with distinct native children',()=>{
  const a=prepareArtwork('Two independent illustrations',[
    {...icon,label:{text:'A'}},{...icon,x:240,label:{text:'B'}},
  ]);
  assert.deepEqual(a.shapes.map(s=>s.id),['icon','icon__caption','icon__dup_2','icon__dup_2__caption']);
  assert.deepEqual(a.idRepairs[0].shapeIds,['icon__dup_2','icon__dup_2__caption']);
  assert.equal(a.shapes.find(e=>e.id==='icon__dup_2__caption')?.text,'B');
  assert.throws(()=>prepareArtwork('Existing authored collision',[{...icon,label:{text:'A'}},{...box,id:'icon__caption'}]),{code:'duplicate-expanded-id'});
});

test('rejects indistinguishable authored duplicate records without inventing or dropping copies',()=>{
  const same={...box},sameReordered={height:box.height,width:box.width,y:box.y,x:box.x,type:box.type,id:box.id};
  const check=(error:unknown)=>{
    const err=error as {code:string,details:{identicalInputIndices:number[][]}};
    assert.equal(err.code,'identical-duplicate-id');
    assert.deepEqual(err.details.identicalInputIndices,[[0,2]]);
    return true;
  };
  assert.throws(()=>prepareArtwork('Duplicate',[box,{...box,x:1000},same]),check);
  assert.throws(()=>prepareArtwork('Reordered keys',[box,{...box,x:1000},sameReordered]),check);
  const different=prepareArtwork('Different objects',[box,{...box,x:1000}]);
  assert.deepEqual(different.shapes.map(s=>s.id),['box','box__dup_2']);
  assert.equal(different.shapes[1].x,1000);
});

test('preflights absent explicit endpoints and frame children before any draft can render',()=>{
  const elements=[box,{...box,x:600},{...box,id:'anchor',x:900},
    {id:'arrow',type:'arrow',connection:{start:{id:'anchor'},end:{id:'missing'}}},
    {id:'region',type:'frame',x:0,y:0,width:1500,height:600,children:['missing-child']},
    {...box,id:'unframed',frameId:'missing-frame'},
  ];
  assert.throws(()=>prepareArtwork('Complete preflight',elements),(error:unknown)=>{
    const failure=error as {code:string,details:{references:{id:string,ownerId:string,inputIndex:number,path:string}[]}};
    assert.equal(failure.code,'missing-element-reference');
    assert.deepEqual(failure.details.references,[
      {id:'missing',ownerId:'arrow',inputIndex:3,path:'connection.end.id'},
      {id:'missing-child',ownerId:'region',inputIndex:4,path:'children.0'},
      {id:'missing-frame',ownerId:'unframed',inputIndex:5,path:'frameId'},
    ]);
    return true;
  });
  const valid=prepareArtwork('Complete generated IDs',[
    {...box,id:'a'},{...box,id:'b',x:600},
    {id:'arrow',type:'arrow',connection:{start:{id:'a'},end:{id:'b'},channels:[{axis:'y',side:'max',gap:30,of:['scene']}]}}
  ]);
  assert.equal(valid.shapes.length,3);
});
