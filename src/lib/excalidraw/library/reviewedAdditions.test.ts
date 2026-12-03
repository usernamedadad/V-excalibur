import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {libraryCatalog,catalogItems} from './catalog';
import {activeBuiltin,prepareBuiltinItem} from './builtinSelection';
import {removedBuiltinItem} from './removedBuiltins';
import {selectLibraryCandidates} from './candidates';
import {browseCategory} from './browseCategories';
import {referenceMaterialCandidates} from './referenceMaterials';

const art=[{id:'art',type:'rectangle',x:0,y:0,width:100,height:100}];
const items=libraryCatalog.items.map(i=>({id:i.id,name:i.name,elements:art}));
const get=(prompt:string)=>selectLibraryCandidates(items,{},prompt).map(i=>i.libraryItemId);
const active=(pack:string)=>libraryCatalog.items.filter(i=>i.packId===pack&&activeBuiltin(i.id)).map(i=>i.itemIndex);

it('enables reviewed AWS products and the selected generic references without restoring the archive',()=>{
 expect(active('aws-architecture')).toEqual(Array.from({length:240},(_,i)=>i));
 expect(active('google-cloud')).toEqual(Array.from({length:139},(_,i)=>i));
 for(const item of libraryCatalog.items.filter(i=>['aws-architecture','google-cloud'].includes(i.packId))){
  expect(removedBuiltinItem(item.id)).toBe(!activeBuiltin(item.id));
 }
 expect(get('绘制机器学习模型、训练笔记本、图片和软件容器')).toEqual(expect.arrayContaining(['lib-aws-architecture-32','lib-aws-architecture-34','lib-aws-architecture-97','lib-aws-architecture-99']));
 expect(get('绘制 Amazon DocumentDB')).toContain('lib-aws-architecture-53');
 expect(get('笔记本电脑')).not.toContain('lib-aws-architecture-32');
 expect(get('用工作流介绍员工入职')).not.toContain('lib-google-cloud-138');
});

it('adds all approved common icons, two computers and specific database-engineering artwork',()=>{
 expect(active('awesome-icons')).toEqual(Array.from({length:24},(_,i)=>i).filter(i=>![1,13,14,20].includes(i)));
 expect(active('computers')).toEqual([0,1]);
 expect(active('database-engineering')).toEqual([0,1]);
 expect(get('程序员使用台式电脑和笔记本电脑')).toEqual(expect.arrayContaining(['lib-database-engineering-0','lib-computers-0','lib-computers-1']));
 expect(get('数据库 TDE 主加密密钥钱包')).toContain('lib-database-engineering-1');
 expect(get('用户支付订单的钱包')).not.toContain('lib-database-engineering-1');
 expect(browseCategory('lib-database-engineering-0')).toBe('people');
 expect(browseCategory('lib-computers-1')).toBe('hardware');
});

it('keeps fixed algorithm templates available explicitly without using them for arbitrary user data',()=>{
 const selected=get('使用素材库里的数组、哈希表、单链表、二叉树、3×3矩阵');
 for(const i of [0,1,4,7,16,21])expect(selected).toContain(`lib-algorithms-${i}`);
 expect(active('algorithms')).toEqual([0,1,2,3,4,7,14,15,16,17,18,19,20,21]);
 for(const i of [5,6,8,9,10,11,12,13])expect(get('算法与数据结构：数组、哈希表、单链表、二叉树、3×3矩阵')).not.toContain(`lib-algorithms-${i}`);
 expect(get('绘制电商用户支付和订单服务').some(id=>id.startsWith('lib-algorithms-'))).toBe(false);
 expect(get('画数组与链表对比，两者保存12、7、25、9').some(id=>id.startsWith('lib-algorithms-'))).toBe(false);
 expect(selectLibraryCandidates(items,{},'画数组与链表对比，两者保存12、7、25、9',[],{catalogue:true})
   .some(item=>item.libraryItemId.startsWith('lib-algorithms-'))).toBe(false);
 expect(get('画 Array numbered - 10')).toContain('lib-algorithms-1');
 const template={libraryItemId:'lib-algorithms-1',name:'Array numbered - 10',aliases:['数组'],width:500,height:70};
 expect(referenceMaterialCandidates([template],'画数组与链表对比，两者保存12、7、25、9')).toEqual([]);
 expect(referenceMaterialCandidates([template],'使用素材库中的数组模板')).toEqual([template]);
 expect(selectLibraryCandidates(items,{},'调整标题',['lib-algorithms-1'],{catalogue:true})
   .some(item=>item.libraryItemId==='lib-algorithms-1')).toBe(true);
 expect(selectLibraryCandidates(items,{'lib-algorithms-1':{name:'我的数组模板',aliases:[],preferred:true,updatedAt:1}},'数组',[],{catalogue:true})
   .some(item=>item.libraryItemId==='lib-algorithms-1')).toBe(true);
 const row=catalogItems.get('lib-algorithms-1')!;
 const pack=libraryCatalog.packs.find(p=>p.id===row.packId)!;
 const raw={...JSON.parse(readFileSync('public'+pack.url,'utf8')).libraryItems[row.itemIndex],id:row.id};
 expect(prepareBuiltinItem(raw).elements.filter((e:{type:string})=>e.type==='text').map((e:{text:string})=>e.text)).toEqual(Array.from({length:10},(_,i)=>String(i)));
});
