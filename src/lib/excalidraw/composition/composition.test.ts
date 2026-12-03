import {expect,it} from 'vitest';
import {compositionFixture} from './composition.fixture';
import {parseCompositionPlan,subjectAnchor} from './plan';
import {layoutComposition} from './layout';
import {depictionMaterials} from './materials';
import {SubjectSketchDecoder,subjectSketch} from './sketches';
import {currentComposition} from './document';
import {compositionRoutes,compositionPorts} from './routing';
import {crossesBox} from '../native/pathGeometry';
import {compositionStyles} from './styles';
import {arrangeComposition} from './topology';
import {wrapMeasuredText} from './textMeasure';
import {supplyLibraryDimensions} from './libraryDimensions';

it('retains declared relationships and unique ownership without inferring an extra peer chain',()=>{
 const p=compositionFixture();expect(p.relations.map(r=>r.id)).toEqual(['entry','route','data','shared']);
 expect(()=>parseCompositionPlan({...p,roots:[...p.roots,'database']})).toThrow('唯一');
 expect(()=>parseCompositionPlan({...p,relations:[{...p.relations[0],to:'missing'}]})).toThrow('引用');
});
it('matches the depicted object rather than requiring a stock symbol to be named after the business service',()=>{
 const s=compositionFixture().subjects[2],receipt={libraryItemId:'receipt',name:'Order receipt',width:60,height:80};
 const clipboard={libraryItemId:'clipboard',name:'Clipboard',width:60,height:80};
 expect(depictionMaterials(s,[receipt,clipboard],'画订单服务')).toEqual([receipt]);
});
it('recalls a base browser for a detailed upload view and keeps unrelated hardware out',()=>{
 const subject=compositionFixture().subjects[0];subject.depiction={object:'电脑浏览器',description:'有上传按钮的浏览器',queries:['laptop browser upload'],features:['上传按钮']};
 const browser={libraryItemId:'browser',name:'Web browser',aliases:['浏览器'],width:100,height:70};
 const desktop={libraryItemId:'desktop',name:'Desktop computer',aliases:['电脑'],width:100,height:70};
 const upload={libraryItemId:'upload',name:'upload',width:50,height:50};
 expect(depictionMaterials(subject,[desktop,upload,browser],'网页端')).toEqual([browser]);
 subject.name='消息队列';subject.depiction={object:'队列管道',description:'任务排队',queries:['message queue pipeline'],features:[]};
 const queue={libraryItemId:'mq',name:'Message Queue',aliases:['消息队列'],width:100,height:70};
 expect(depictionMaterials(subject,[browser,queue],'消息队列')).toEqual([queue]);
});
it('uses known library proportions for omitted dimensions without accepting explicit zero sizes',()=>{
 const sizes=new Map([['browser',{width:800,height:600}]]);
 const base={id:'browser',type:'library',x:0,y:0,libraryItemId:'browser'};
 expect(supplyLibraryDimensions(base,sizes)).toMatchObject({width:120,height:90});
 expect(supplyLibraryDimensions({...base,width:80},sizes)).toMatchObject({width:80,height:60});
 expect(supplyLibraryDimensions({...base,width:0,height:0},sizes)).toMatchObject({width:0,height:0});
});
it('uses requested dependencies to arrange units while preserving listed layouts and graph identity',()=>{
 const p=compositionFixture();p.arrangement='relations';p.roots=['support','business','access'];
 p.relations=[{id:'route',from:'gateway',to:'orders',kind:'request',direction:'forward',label:''},
  {id:'support',from:'orders',to:'events',kind:'request',direction:'forward',label:''}];
 expect(arrangeComposition(p).roots).toEqual(['access','business','support']);
 expect(arrangeComposition(p).relations).toEqual(p.relations);
 p.arrangement='listed';expect(arrangeComposition(p).roots).toEqual(p.roots);
});
it('wraps measured labels without overflowing their available width',()=>{
 const wrapped=wrapMeasuredText('用户上传图片的 Web browser 界面',80,s=>[...s].reduce((n,c)=>n+(/[a-z\s]/i.test(c)?6:12),0));
 expect(wrapped.split('\n').length).toBeGreaterThan(1);
 expect(wrapped.split('\n').every(s=>[...s].reduce((n,c)=>n+(/[a-z\s]/i.test(c)?6:12),0)<=80)).toBe(true);
});
it('preserves explicit colour choices and inherits ownership without changing the graph',()=>{
 const p=compositionFixture();p.groups[1].style={strokeColor:'#8b5ab0',backgroundColor:'#f8f0ff'};
 p.subjects[2].style={strokeColor:'#aa7700',backgroundColor:'#fff8dc',textColor:'#332200'};
 const styles=compositionStyles(p);
 expect(styles.get('orders')).toEqual(p.subjects[2].style);
 expect(styles.get('database')?.strokeColor).toBe('#aa7700');
 expect(styles.get('business')?.backgroundColor).toBe('#f8f0ff');
 expect(p.relations.map(r=>r.id)).toEqual(['entry','route','data','shared']);
});
it('keeps an explicitly monochrome plan neutral instead of forcing a multicolour palette',()=>{
 const p=compositionFixture();p.accent='#222222';
 const styles=compositionStyles(p);expect([...styles.values()].every(s=>s.strokeColor==='#222222')).toBe(true);
});
it('lays out complete owner units before routing and keeps the same placement regardless of sketch arrival order',()=>{
 const p=compositionFixture(),measure=(s:string,n:number)=>({width:s.length*n,height:n*1.3});
 const layout=layoutComposition(p,measure),order=layout.subjects.get('orders')!,db=layout.subjects.get('database')!;
 expect(db.main.y).toBeGreaterThan(order.main.y+order.main.height);
 expect(db.main.x+db.main.width/2).toBeCloseTo(order.main.x+order.main.width/2);
 const routes=compositionRoutes(p,layout).filter(e=>e.type==='arrow');
 expect(routes).toHaveLength(p.relations.length);
 expect(routes.find(e=>e.id==='nc-edge-data')?.end?.id).toBe(subjectAnchor('database'));
});
it('routes to a wide gateway around intervening content without losing its destination',()=>{
 const p=compositionFixture(),measure=(s:string,n:number)=>({width:s.length*n,height:n*1.3});
 p.relations=[{id:'entry',from:'web',to:'gateway',label:'',kind:'request',direction:'forward'}];
 const layout=layoutComposition(p,measure),web=layout.subjects.get('web')!,gateway=layout.subjects.get('gateway')!;
 web.main=web.anchor={x:150,y:80,width:156,height:130};gateway.main=gateway.anchor={x:32,y:338,width:700,height:70};
 const blocker={x:150,y:238,width:156,height:72};
 layout.subjects.set('obstacle',{...web,main:blocker,anchor:blocker});
 const ports=compositionPorts(p,layout);expect(ports.get('entry')?.end.coordinate).toBe(228);
 expect(ports.get('entry')?.start.side).toBe('bottom');expect(ports.get('entry')?.end.side).toBe('top');
 const arrow=compositionRoutes(p,layout,ports).find(e=>e.type==='arrow')!;
 const points=arrow.points!.map(([x,y])=>[x+arrow.x,y+arrow.y] as [number,number]);
 expect(points.slice(1).some((point,i)=>crossesBox(points[i],point,{x:150,y:238,right:306,bottom:310}))).toBe(false);
 expect(arrow.end?.id).toBe(subjectAnchor('gateway'));
});
it('streams complete subject packets and disallows undeclared subjects, borrowed assets and global geometry',()=>{
 const value={subjects:[{id:'orders',name:'模型重复写的名称',elements:[{id:'paper',type:'rectangle',x:0,y:0,width:60,height:80}]}]};
 const raw=JSON.stringify(value),decoder=new SubjectSketchDecoder();
 expect(decoder.feed(raw.slice(0,-4))).toEqual([]);
 const packets=decoder.feed(raw.slice(-4),true);expect(packets).toHaveLength(1);
 const subjects=new Map(compositionFixture().subjects.map(s=>[s.id,s]));
 expect(subjectSketch(packets[0],subjects,new Map()).elements[0].id).toBe('art-orders-1');
 expect(()=>subjectSketch({id:'other',elements:[]},subjects,new Map())).toThrow('未规划');
 expect(()=>subjectSketch({id:'orders',elements:[{id:'case',type:'library',x:0,y:0,width:60,height:80,libraryItemId:'case'}]},subjects,new Map())).toThrow('不属于');
});
it('requires a deliberate material decision when a matching stock object is available',()=>{
 const subjects=new Map(compositionFixture().subjects.map(s=>[s.id,s])),allowed=new Map([['orders',['receipt']]]);
 const packet={id:'orders',elements:[{id:'paper',type:'rectangle',x:0,y:0,width:60,height:80}]};
 expect(()=>subjectSketch(packet,subjects,allowed)).toThrow('已有对应素材');
 expect(subjectSketch({...packet,materialReason:'需要可辨认的订单明细，现有候选缺少对应内容区域'},subjects,allowed).elements).toHaveLength(1);
});
it('retains an edited subject name and never restores an explicitly deleted data subject',()=>{
 const p=compositionFixture();
 const scene=[{id:'nc-title',type:'text',customData:{nativeComposition:p}},
  ...p.subjects.filter(s=>s.id!=='database').map(s=>({id:subjectAnchor(s.id),type:'rectangle'})),
  ...p.groups.map(g=>({id:subjectAnchor(g.id),type:'rectangle'})),
  {id:'nc-caption-orders',type:'text',text:'交易服务',originalText:'订单服务'}];
 const doc=currentComposition(scene);expect(doc?.plan.subjects.find(s=>s.id==='orders')?.name).toBe('交易服务');
 expect(doc?.plan.subjects.some(s=>s.id==='database')).toBe(false);
 expect(doc?.plan.relations).toEqual([]);
});
