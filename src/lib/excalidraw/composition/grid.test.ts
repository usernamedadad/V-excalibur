import {expect,it} from 'vitest';
import {compositionFixture} from './composition.fixture';
import {parseCompositionPlan} from './plan';
import {layoutComposition} from './layout';
import {compositionPorts,compositionRoutes} from './routing';
import {currentComposition} from './document';

const measure=(text:string,size:number,max:number)=>({width:Math.min(text.length*size,max),height:size*1.3});
function fixture(){
 const plan=compositionFixture();
 plan.subjects=plan.subjects.filter(s=>s.id!=='database');
 plan.groups=[];plan.roots=['web','gateway','orders','events'];
 plan.grid=[{id:'web',row:0,column:0},{id:'events',row:0,column:1},
  {id:'gateway',row:1,column:0,columnSpan:2},{id:'orders',row:2,column:0}];
 plan.relations=[{id:'entry',from:'web',to:'gateway',label:'',kind:'request',direction:'forward'},
  {id:'route',from:'gateway',to:'orders',label:'',kind:'request',direction:'forward'}];
 return plan;
}
it('preserves measured alignment and a shared spanning entrance independently of listed child order',()=>{
 const plan=parseCompositionPlan(fixture()),layout=layoutComposition(plan,measure);
 const web=layout.subjects.get('web')!,orders=layout.subjects.get('orders')!,gateway=layout.subjects.get('gateway')!;
 expect(web.main.x+web.main.width/2).toBeCloseTo(orders.main.x+orders.main.width/2);
 expect(gateway.main.width).toBeGreaterThan(web.main.width*2);
 expect(web.main.y+web.main.height).toBeLessThan(gateway.main.y);
 expect(gateway.main.y+gateway.main.height).toBeLessThan(orders.main.y);
 const routes=compositionRoutes(plan,layout).filter(r=>r.type==='arrow');
 expect(routes).toHaveLength(2);
 for(const route of routes)expect(route.points!.every(([x])=>Math.abs(x)<1e-8)).toBe(true);
});
it('rejects ambiguous placements before rendering and retains previous documents without grid',()=>{
 const plan=fixture();expect(()=>parseCompositionPlan(compositionFixture())).not.toThrow();
 expect(()=>parseCompositionPlan({...plan,grid:plan.grid!.slice(1)})).toThrow('全部直接成员');
 plan.grid![1].column=0;expect(()=>parseCompositionPlan(plan)).toThrow('不能重叠');
 plan.grid![1].column=11;plan.grid![1].columnSpan=2;expect(()=>parseCompositionPlan(plan)).toThrow('超出');
});
it('honours author-selected connection faces without substituting graph endpoints',()=>{
 const plan=fixture();plan.relations[0].fromSide='right';plan.relations[0].toSide='left';
 const ports=compositionPorts(plan,layoutComposition(plan,measure));
 expect(ports.get('entry')?.start).toMatchObject({id:'web',side:'right'});
 expect(ports.get('entry')?.end).toMatchObject({id:'gateway',side:'left'});
});
it('prunes deleted grid members on an existing scene without reviving them or losing the plan',()=>{
 const plan=fixture();const scene=[{id:'nc-title',type:'text',customData:{nativeComposition:plan}},
  ...plan.subjects.filter(s=>s.id!=='events').map(s=>({id:`nc-${s.id}`,type:'rectangle'}))];
 const current=currentComposition(scene);expect(current).not.toBeNull();
 expect(current?.plan.grid?.map(c=>c.id)).not.toContain('events');
 expect(()=>parseCompositionPlan(current!.plan)).not.toThrow();
});
it('reserves measured space for a visible scope mechanism without inventing peer calls',()=>{
 const plan=compositionFixture();plan.groups[1].description='组内通过 HTTP/gRPC 同步通信';
 const layout=layoutComposition(plan,measure),note=layout.notes.get('business')!;
 expect(note).toBeDefined();expect(layout.subjects.get('orders')!.main.y).toBeGreaterThan(note.y+note.height);
 expect(plan.relations.map(r=>r.id)).toEqual(['entry','route','data','shared']);
});
it('does not silently lose an explicitly illustrated concept when the redundant object field is empty',()=>{
 const plan=compositionFixture(),db=plan.subjects.find(s=>s.id==='database')!;
 db.depiction.object='';db.depiction.concept='数据库';
 expect(parseCompositionPlan(plan).subjects.find(s=>s.id==='database')?.depiction.object).toBe('数据库');
 db.presentation='text';expect(parseCompositionPlan(plan).subjects.find(s=>s.id==='database')?.depiction.object).toBe('');
});
