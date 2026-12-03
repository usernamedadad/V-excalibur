import type {NativeSkeleton} from '@/lib/excalidraw/native/protocol';
import type {DesignLibraryItem} from '@/lib/excalidraw/library/metadata';
import {ecosystemMaterialNames,materialEcosystem} from '@/lib/excalidraw/library/productScope';
import {matchesLibraryTerm} from '@/lib/excalidraw/library/matchTerm';
import {normalizeLibraryName} from '@/lib/excalidraw/library/metadata';
import {NativeSceneFailure} from '@/lib/excalidraw/native/failure';

const actor='(?:(?:终端)?用户|客户端|访问者|users?|clients?|visitors?)';
const genericActor=new RegExp(`^${actor}(?:\\s*[/／、,，]\\s*${actor})*$`,'i');

/** Reject unambiguous actor/product substitutions. A shortened product name or
 * a business caption alone is not evidence of a semantic error; do not start a
 * paid correction just because an exact catalogue alias was omitted. Broader
 * diagram semantics still require real-result review. */
export function assertNativeMaterialIdentity(elements:readonly NativeSkeleton[],library:readonly DesignLibraryItem[]){
  const byId=new Map(library.map(item=>[item.libraryItemId,item]));
  for(const element of elements){
    if(element.type!=='library'||!element.name)continue;
    const item=byId.get(element.libraryItemId!);
    if(!item||!materialEcosystem(item))continue;
    if(ecosystemMaterialNames(item).some(term=>matchesLibraryTerm(element.name!,normalizeLibraryName(term))))continue;
    if(!genericActor.test(element.name.trim()))continue;
    throw new NativeSceneFailure(`素材身份不匹配：元素 ${element.id} 把「${item.name}」声明成「${element.name}」。产品图标须保留实际产品名称；通用角色改用合适素材或自绘，保留其业务文字与关系`,
      {stage:'material',code:'library-identity-mismatch',elementId:element.id,libraryItemId:item.libraryItemId});
  }
}
