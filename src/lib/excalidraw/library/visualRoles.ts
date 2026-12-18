import {normalizeLibraryName,type DesignLibraryItem} from './metadata';
import {matchesLibraryTerm} from './matchTerm';

// Only generic artwork may match a role phrase inside a business name.
// Never infer a specific vendor from a technology category.
const roleAliases:Record<string,string[]> = {
  'Backend service':['service','microservice','服务','微服务','Edge Functions','边缘函数'],
  'Relational database':['database','数据库'],
  'In-memory cache':['cache','缓存'],
  'AI agent':['agent','代理助手'],
  'Language model':['LLM','大模型','AI model','OCR','语言模型'],
  'Authentication service':['auth','authentication','JWT authentication','用户认证','鉴权','登录认证'],
  'Object storage':['storage','对象存储'],
  'File storage':['文件存储','文件储存'],
  'Event broadcast':['realtime','实时更新','实时订阅','实时推送','状态推送'],
  'Delivery truck':['delivery','配送','物流配送'],
  'Inventory package':['parcel','包裹','库存商品'],
  'Customer support':['help desk','客户服务','客服'],
  'User group':['team','团队'],
  'Document':['report','报告','文档'],
  'Translation':['翻译服务'],
  'Email service':['email','邮件通知'],
  'Location service':['地图定位','定位服务'],
  'Web application':['frontend','前端'],
  'Background worker':['worker','后台任务'],
};

export function neutralResolver(pool:readonly DesignLibraryItem[]) {
  const names = new Map<string,string|null>();
  for (const item of pool) {
    if (!item.libraryItemId.startsWith('lib-system-symbols-')) continue;
    for (const name of [item.name,...item.aliases ?? [],...roleAliases[item.name] ?? []]) {
      const key=normalizeLibraryName(name);
      if (key) names.set(key,names.has(key) && names.get(key)!==item.libraryItemId ? null : item.libraryItemId);
    }
  }
  return (label:string,exact:boolean) => {
    const words=label.normalize('NFKC').trim().split(/[\s_.-]+/);
    const term=normalizeLibraryName(label);
    if (names.has(term) || exact) return names.get(term);
    // Longest suffix wins. Require word boundaries for Latin names.
    for (let i=1;i<words.length;i++) {
      const suffix=normalizeLibraryName(words.slice(i).join(' '));
      if (names.has(suffix)) return names.get(suffix);
    }
    for (let i=1;i<term.length;i++) {
      if (/[\u4e00-\u9fff]/.test(term[i]) && names.has(term.slice(i))) return names.get(term.slice(i));
    }
  };
}


/** Match whole role names in prose, never infer a brand from a job. */
export function roleHints(text:string,pool:readonly DesignLibraryItem[]){
  const ids=new Set<string>();
  for(const item of pool){
    if(!item.libraryItemId.startsWith('lib-system-symbols-'))continue;
    const names=[item.name,...roleAliases[item.name]??[]];
    if(names.some(name=>matchesLibraryTerm(text,normalizeLibraryName(name))))ids.add(item.libraryItemId);
  }
  return ids;
}
export function detailRole(text:string,pool:readonly DesignLibraryItem[]){
  const ids=roleHints(text,pool);
  return ids.size===1?[...ids][0]:undefined;
}
