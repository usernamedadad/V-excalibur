import {describe,expect,it} from 'vitest';
import {libraryDesignCatalog} from './catalog';
import {detailRole,neutralResolver} from './visualRoles';
import {resolveSubjects} from './graph';

const pool=libraryDesignCatalog();
const resolve=neutralResolver(pool);
describe('shared role vocabulary',()=>{
  it.each([['配送','Delivery truck'],['客户服务','Customer support'],['文件存储','File storage'],
    ['登录认证','Authentication service'],['实时更新','Event broadcast'],['团队','User group']])(
    'resolves %s consistently across retrieval and graph generation',(label,name)=>{
      const id=pool.find(x=>x.name===name&&x.libraryItemId.startsWith('lib-system-symbols-'))!.libraryItemId;
      expect(resolve(label,true)).toBe(id);
      expect(resolveSubjects({nodes:[{id:'n',label}],edges:[]})[0].asset).toBe(id);
      expect(neutralResolver(pool.filter(x=>x.libraryItemId!==id))(label,true)).toBeFalsy();
    });
  it('abstains for competing responsibilities and respects explicit opt-out',()=>{
    expect(detailRole('客服与配送',pool)).toBeUndefined();
    expect(resolveSubjects({nodes:[{id:'n',label:'客服',asset:'none'}],edges:[]})[0].asset).toBeUndefined();
  });
});