import {expect,it} from 'vitest';
import {selectSubjectMaterials,assertSubjectMaterials,type MaterialSubject} from './subjectMaterials';
const pool=[{libraryItemId:'case',name:'公文包',aliases:['briefcase'],width:40,height:40},
 {libraryItemId:'clipboard',name:'剪贴板',aliases:['clipboard'],width:40,height:50},
 {libraryItemId:'edge',name:'Microsoft Edge',aliases:['浏览器','Edge浏览器'],width:40,height:40},
 {libraryItemId:'browser',name:'Browser window',aliases:['浏览器','browser'],width:60,height:40},
 {libraryItemId:'user',name:'User',aliases:['用户','人物','person'],width:40,height:50}];
const subject:MaterialSubject={groupId:'af-subject-1-1',family:'业务',name:'订单服务',kind:'capability',depiction:'订单单据，订单编号与商品条目',queries:['公文包','剪贴板','订单单据']};
it('does not turn a generic office object into a business service even when a model asks for that tool',()=>{
 expect(selectSubjectMaterials(subject,pool,'画订单服务')).toEqual([]);
 expect(selectSubjectMaterials({...subject,name:'用户服务',depiction:'用户',queries:['用户']},pool,'画用户服务').map(i=>i.libraryItemId)).toEqual(['user']);
});
it('retains a briefcase when the requested object actually is a briefcase',()=>{
 expect(selectSubjectMaterials({...subject,name:'公文包',kind:'object',queries:['公文包']},pool,'画公文包').map(i=>i.libraryItemId)).toEqual(['case']);
});
it('does not turn a desktop computer context keyword into a browser identity',()=>{
 const desktop={libraryItemId:'lib-it-21',name:'Desktop computer',aliases:['台式电脑','电脑'],width:60,height:40};
 const browser={...subject,name:'Web浏览器',kind:'object' as const,queries:['web browser window']};
 expect(selectSubjectMaterials(browser,[desktop], '画Web浏览器')).toEqual([]);
 expect(selectSubjectMaterials({...browser,name:'Web端',queries:['电脑']},[desktop],'画Web端')).toEqual([desktop]);
});
it('matches the resource itself rather than modifiers or a broad search category',()=>{
 const db={libraryItemId:'lib-software-architecture-1',name:'Database',aliases:['数据库'],width:40,height:50};
 const documentdb={libraryItemId:'lib-aws-architecture-53',name:'AWS DocumentDB',aliases:['文档数据库'],width:40,height:50};
 const resource={...subject,name:'用户数据库',kind:'resource' as const,queries:['user database cylinder','account db icon']};
 expect(selectSubjectMaterials(resource,[pool[4],db,documentdb],'画用户数据库')).toEqual([db]);
 expect(selectSubjectMaterials({...resource,queries:['user']},[pool[4],db],'画用户数据库')).toEqual([]);
 expect(selectSubjectMaterials({...resource,name:'文档数据库',queries:['文档数据库']},[db,documentdb],'画文档数据库')).toEqual(expect.arrayContaining([documentdb]));
});
it('allows browser instances for a generic browser but locks an explicitly named browser identity',()=>{
 const browser={...subject,name:'浏览器',kind:'object' as const,queries:['浏览器']};
 expect(selectSubjectMaterials(browser,pool,'画浏览器').map(i=>i.libraryItemId)).toEqual(expect.arrayContaining(['edge','browser']));
 expect(selectSubjectMaterials({...browser,name:'Edge',identity:'Edge'},pool,'画Edge浏览器').map(i=>i.libraryItemId)).toEqual(['edge']);
});
it('rejects borrowing a different subject’s stock before it can become a preview',()=>{
 const choices=[{...subject,items:[]},{...subject,groupId:'af-subject-2-1',name:'公文包',kind:'object' as const,items:[pool[0]]}];
 const icon={id:'wrong',type:'library' as const,libraryItemId:'case',x:0,y:0,width:40,height:40,groupIds:[subject.groupId]};
 expect(()=>assertSubjectMaterials([icon],choices)).toThrow('订单服务');
 expect(()=>assertSubjectMaterials([{...icon,groupIds:['af-subject-2-1']}],choices)).not.toThrow();
 expect(()=>assertSubjectMaterials([{...icon,groupIds:[]}],choices)).toThrow('未声明其实际主体');
 try { assertSubjectMaterials([icon],choices); } catch(error) {
  expect(error).toMatchObject({diagnostic:{stage:'material',code:'library-identity-mismatch',elementId:'wrong',libraryItemId:'case'}});
 }
});
