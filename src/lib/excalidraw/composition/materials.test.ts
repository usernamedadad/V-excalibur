import {expect,it} from 'vitest';
import {compositionFixture} from './composition.fixture';
import {completeStockDepictions,depictionMaterials,compositionMaterialContext,exactCompositionMaterial} from './materials';
import selection from '../../../../public/libraries/selection.json';
import {libraryDesignCatalog} from '../library/catalog';

const database={libraryItemId:'db',name:'Database',aliases:['数据库'],width:60,height:70};
const documentdb={libraryItemId:'documentdb',name:'AWS DocumentDB',aliases:['文档数据库','document database'],width:60,height:60};
const subject=()=>({...compositionFixture().subjects[3],name:'文档数据库',depiction:{
 object:'数据库圆柱体',concept:'数据库',description:'带文档标记的数据库',queries:['文档数据库','document database'],features:['文档标记']}});

it('keeps a requested specific resource ahead of a matching generic outline',()=>{
 expect(depictionMaterials(subject(),[database,documentdb],'画文档数据库')).toEqual([documentdb]);
});
it('recognises refinements in either language and without the optional concept',()=>{
 const english={...subject(),name:'Document database',depiction:{...subject().depiction,object:'database cylinder',concept:'database',queries:['document database']}};
 expect(depictionMaterials(english,[database,documentdb],'document database')).toEqual([documentdb]);
 const noConcept=subject();delete (noConcept.depiction as {concept?:string}).concept;
 expect(depictionMaterials(noConcept,[database,documentdb],'文档数据库')).toEqual([documentdb]);
});
it('still uses a generic database when no requested specialised stock exists',()=>{
 expect(depictionMaterials(subject(),[database],'文档数据库')).toEqual([database]);
 const generic=subject();generic.name='用户数据库';generic.depiction.queries=['数据库'];
 expect(depictionMaterials(generic,[documentdb,database],'用户数据库')).toEqual([database]);
});
it('does not promote an unrelated office object merely because it is queried',()=>{
 const order=compositionFixture().subjects[2];order.depiction.queries=['clipboard','briefcase','order receipt'];
 const clipboard={...database,libraryItemId:'clipboard',name:'Clipboard',aliases:[]};
 const receipt={...database,libraryItemId:'receipt',name:'Order receipt',aliases:['订单单据']};
 expect(depictionMaterials(order,[clipboard,receipt],'订单服务')).toEqual([receipt]);
});
it('handles another specific category without a document-database special case',()=>{
 const queue={...database,libraryItemId:'mq',name:'Message Queue',aliases:['消息队列']};
 const deadletter={...queue,libraryItemId:'dlq',name:'Dead Letter Queue',aliases:['死信消息队列']};
 const item={...subject(),name:'死信消息队列',depiction:{...subject().depiction,concept:'消息队列',object:'队列管道',queries:['死信消息队列']}};
 expect(depictionMaterials(item,[queue,deadletter],'死信消息队列')).toEqual([deadletter]);
});
it('does not narrow a generic browser to a brand because of an extra synonym query',()=>{
 const edge={...database,libraryItemId:'edge',name:'Microsoft Edge',aliases:['浏览器','网页浏览器']};
 const browser={...database,libraryItemId:'browser',name:'Web browser',aliases:['浏览器']};
 const item={...subject(),name:'浏览器',depiction:{...subject().depiction,concept:'浏览器',object:'电脑显示器上的浏览器窗口',queries:['浏览器','网页浏览器']}};
 expect(depictionMaterials(item,[edge,browser],'浏览器').map(i=>i.libraryItemId)).toEqual(['edge','browser']);
});
it('explains supported graphic aliases without silently selecting a branded deployment',()=>{
 expect(compositionMaterialContext(subject(),documentdb).depictionMatch).toEqual({matchedAliases:['文档数据库','document database'],requestedIdentity:''});
 expect(compositionMaterialContext({...subject(),identity:'Amazon DocumentDB'},documentdb).depictionMatch.requestedIdentity).toBe('Amazon DocumentDB');
 expect(selection.items['lib-aws-architecture-53'].appearance).toContain('文档数据库类别');
});
it('resolves a unique exact stock while preserving explicit drawing and ambiguous choices',()=>{
 expect(exactCompositionMaterial(subject(),[documentdb])).toEqual(documentdb);
 const custom={...subject(),depiction:{...subject().depiction,source:'draw' as const}};
 expect(depictionMaterials(custom,[database,documentdb],'完全自绘文档数据库')).toEqual([]);
 expect(exactCompositionMaterial(custom,[documentdb])).toBeUndefined();
 expect(exactCompositionMaterial(subject(),[documentdb,{...documentdb,libraryItemId:'alternative'}])).toBeUndefined();
 expect(exactCompositionMaterial(subject(),[database])).toBeUndefined();
});
it('keeps a concrete resource identity ahead of the noun describing its outline',()=>{
 const storage={...database,libraryItemId:'storage',name:'Object Storage',aliases:['对象存储','object storage']};
 const container={...database,libraryItemId:'container',name:'Container (AWS style)',aliases:['容器']};
 const item={...subject(),name:'对象存储',depiction:{object:'对象存储容器',description:'保存文件的容器',queries:['对象存储','object storage'],features:[]}};
 expect(depictionMaterials(item,[container,storage],'对象存储')).toEqual([storage]);
});

it('resolves a requested Azure resource ahead of the Azure ecosystem logo',()=>{
 const logo={...database,libraryItemId:'azure-logo',name:'Azure logo',aliases:['Azure']};
 const vault={...database,libraryItemId:'vault',name:'Azure Key Vault',aliases:['Azure 密钥保管库']};
 const item={...subject(),name:vault.name,identity:vault.name,depiction:{...subject().depiction,object:vault.name}};
 const materials=depictionMaterials(item,[logo,vault],'应用从 Azure Key Vault 读取密钥');
 expect(materials).toEqual([vault]);
 expect(exactCompositionMaterial(item,materials)).toEqual(vault);
});

it('reuses AWS icons for products chosen in a short AWS plan without promoting generic roles',()=>{
 const pool=libraryDesignCatalog();
 const prompt='画一个复杂的aws架构图';
 const examples=[
  ['CloudFront CDN','lib-aws-architecture-209'],
  ['API Gateway','lib-aws-architecture-233'],
  ['Application Load Balancer','lib-aws-architecture-229'],
  ['ECS Cluster','lib-aws-architecture-98'],
  ['Lambda Functions','lib-aws-architecture-87'],
  ['EC2 Auto Scaling Group','lib-aws-architecture-88'],
  ['RDS Database','lib-aws-architecture-62'],
  ['DynamoDB Table','lib-aws-architecture-55'],
  ['S3 Storage','lib-aws-architecture-74'],
  ['SQS Queue','lib-aws-architecture-106'],
  ['SNS Topic','lib-aws-architecture-105'],
  ['CloudWatch','lib-aws-architecture-155'],
  ['IAM','lib-aws-architecture-192'],
 ];
 for(const [name,id] of examples){
  const item={...subject(),name,depiction:{object:'服务图案',description:'架构组件',queries:[],features:[]}};
  const matches=depictionMaterials(item,pool,prompt);
  expect(exactCompositionMaterial(item,matches,prompt)?.libraryItemId,name).toBe(id);
 }
 const generic={...subject(),name:'Application Load Balancer',depiction:{object:'负载均衡器',description:'',queries:[],features:[]}};
 expect(depictionMaterials(generic,pool,'画普通系统的负载均衡').map(item=>item.libraryItemId)).not.toContain('lib-aws-architecture-229');
 const draw={...generic,depiction:{...generic.depiction,source:'draw' as const}};
 expect(depictionMaterials(draw,pool,prompt)).toEqual([]);
 const gateway={...generic,name:'API Gateway'};
 expect(depictionMaterials(gateway,pool,'画 AWS 和 Google Cloud 对照架构')
  .some(item=>['lib-aws-architecture-233','lib-google-cloud-6'].includes(item.libraryItemId))).toBe(false);
});

it('resolves the Google shorthand from the request and uses distinct planned GCP products',()=>{
 const pool=libraryDesignCatalog();
 const prompt='画一个Google架构图把';
 const names=[
  ['Cloud Load Balancing',51],['API Gateway',6],['Google Cloud Run',58],['GKE Cluster',96],
  ['Cloud SQL',64],['Cloud Storage',65],['BigQuery',18],['Cloud Logging',52],['Compute Engine VM',73],
 ] as const;
 for(const [name,index] of names){
  const planned={...subject(),name,identity:name};
  const found=depictionMaterials(planned,pool,prompt);
  expect(exactCompositionMaterial(planned,found,prompt)?.libraryItemId,name).toBe('lib-google-cloud-'+index);
 }
 const gateway={...subject(),name:'API Gateway',identity:'API Gateway'};
 expect(depictionMaterials(gateway,pool,'画 Google 公司的组织架构')).toEqual([]);
});

it('completes an illustration with a unique neutral VM while respecting explicit text and drawing choices',()=>{
 const pool=libraryDesignCatalog();
 const plan=compositionFixture();
 const vm={...subject(),name:'Virtual Machines',presentation:'illustration' as const,depiction:{object:'',description:'虚拟机',queries:[],features:[]}};
 plan.subjects=[vm,{...vm,id:'text',presentation:'text'},{...vm,id:'draw',depiction:{...vm.depiction,source:'draw'}}];
 const prompt='画 VMware 虚拟化部署架构';
 const [illustration,text,drawing]=completeStockDepictions(plan,pool,prompt).subjects;
 expect(illustration.depiction.object).toBe('虚拟机');
 expect(text.depiction.object).toBe('');
 expect(drawing.depiction.object).toBe('');
 const selected=depictionMaterials(illustration,pool,prompt);
 expect(exactCompositionMaterial(illustration,selected,prompt)?.libraryItemId).toBe('lib-virtual-machine-0');
});
