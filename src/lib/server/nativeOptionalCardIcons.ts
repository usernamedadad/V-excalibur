import { type NativeSkeleton, skeletonSchema } from '@/lib/excalidraw/native/protocol';
import { libraryDesignCatalog } from '@/lib/excalidraw/library/catalog';
import { normalizeLibraryName, type DesignLibraryItem } from '@/lib/excalidraw/library/metadata';
import {neutralResolver,detailRole} from '@/lib/excalidraw/library/visualRoles';
import {exactEcosystemMaterial,materialEcosystem,requestedMaterialEcosystems} from '@/lib/excalidraw/library/productScope';
import {nativeAssetFitsIntent} from './nativeRoleLibrary';

const onlyOfficial = /official(?: brand)? (?:icons?|logos?) only|仅(?:用|使用)?官方(?:图标|标志)|只(?:用|使用)?品牌(?:图标|标志)/i;
const noArtwork = /纯文字|仅(?:用|使用)?文字|只(?:用|使用)?文字|(?:不(?:要|用|使用|加|配|放)|别(?:用|加|配|放)|禁止(?:用|加|配|放))(?:任何|任何的)?\s*(?:图标|图案|插图|素材|配图)|无(?:图标|配图)|\b(?:text[ -]only|no (?:icons?|artwork|images?|illustrations?|pictograms?|stock assets?)|(?:omit|skip|avoid|without|never add|do not (?:add|use)|don['’]t (?:add|use))\s+(?:any\s+)?(?:icons?|artwork|images?|illustrations?|pictograms?))\b/i;
const notArchitectureCards = /时序图|泳道图|类图|ER\s*图|组织结构图|\b(?:sequence diagram|swimlane|UML|class diagram|ER diagram)\b/i;
const idsAtStart = (items: readonly DesignLibraryItem[], ids: readonly string[]) => {
  const selected = new Set(ids);
  return libraryDesignCatalog(items.filter(item => selected.has(item.libraryItemId)).map(item => item.libraryItemId));
};

/** Fill only an optional illustration role on a new, non-empty structured
 * diagram. Request candidates are an upper bound, never a source of invented
 * or disabled stock. Pre-existing scene and authored artwork are out of scope. */
export function nativeOptionalCardIcons(scene: readonly NativeSkeleton[], chosen: readonly DesignLibraryItem[],
  initiallyOffered: readonly string[], request: string, sceneIds?: ReadonlySet<string>, effectiveRequest = request): NativeSkeleton[] {
  if (notArchitectureCards.test(request) || noArtwork.test(effectiveRequest) || !initiallyOffered.length || !chosen.length) return [];
  const pool = idsAtStart(chosen, initiallyOffered);
  const poolIds = new Set(pool.map(item => item.libraryItemId));
  const resolve=neutralResolver(pool);
  const wantsArtwork = /图标|配图|素材|标志|\b(?:icons?|logos?|pictograms?|artwork|illustrations?)\b/i.test(effectiveRequest);
  const exactOnly=onlyOfficial.test(effectiveRequest);
  const requestedPlatforms=requestedMaterialEcosystems(request);
  const byId=new Map(scene.map(item=>[item.id,item]));
  const ownedText = new Set(scene.flatMap(({ contentSlots: s }) => s ? [s.title,s.body,s.footer] : []));
  const occupied = new Set(sceneIds ?? byId.keys());
  const patches: NativeSkeleton[] = [], added = new Set<string>();
  const eligible = (card: NativeSkeleton) => {
    const slots = card.contentSlots;
    return !!slots && !added.has(card.id) && !card.angle && Number(card.width) >= 210 && Number(card.height) >= 78
      && slots.layout === 'text' && !slots.artwork.length && !slots.supplementalArtwork && !slots.footer
      && !!card.children && card.children.every(id => [slots.title, slots.body].includes(id))
      && !(card.groupIds?.at(-1) && scene.some(part => part.id !== card.id && !card.children?.includes(part.id)
        && part.type !== 'text' && part.groupIds?.includes(card.groupIds!.at(-1)!)));
  };
  const titleOf = (card: NativeSkeleton) => byId.get(card.contentSlots!.title)?.text?.trim() || '';
  const add = (card: NativeSkeleton, match: string) => {
    if (occupied.size >= 2000) return false;
    const id = `${card.id}__auto_icon`;
    if (id.length > 80 || occupied.has(id)) return false;
    const asset = skeletonSchema.safeParse({ id, type:'library', libraryItemId:match,
      x:card.x+18, y:card.y+18, width:44, height:44, groupIds:card.groupIds });
    const decorated = skeletonSchema.safeParse({...card, children:[...card.children!,id],
      contentSlots:{...card.contentSlots!,supplementalArtwork:id}});
    if (!asset.success || !decorated.success) return false;
    patches.push(asset.data, decorated.data);
    occupied.add(id); added.add(card.id);
    return true;
  };

  // Decide eligibility once per sibling family. Isolated callouts and
  // explicitly composed artwork stay intact. No dependence on vendor names.
  const parents=new Map<string,NativeSkeleton>();
  for(const panel of scene) if(!panel.contentSlots && panel.type==='rectangle')
    for(const child of panel.children??[])parents.set(child,panel);
  const families=new Map<NativeSkeleton|undefined,NativeSkeleton[]>();
  for(const card of scene) if(card.contentSlots){
    const owner=parents.get(card.id);
    const family=families.get(owner)??[];
    family.push(card);families.set(owner,family);
  }
  for(const [panel,peers] of families){
    if(peers.length<2 || peers.some(c=>c.contentSlots?.layout==='icon-top')) continue;
    const minY=Math.min(...peers.map(c=>c.y));
    const heading=panel ? panel.name || panel.label?.text || scene.find(t=>t.type==='text'&&!ownedText.has(t.id)
      && t.y>=panel.y && t.y+Number(t.fontSize||20)<=minY && t.x>=panel.x && t.x<panel.x+Number(panel.width))?.text || '' : '';
    const platforms=requestedMaterialEcosystems(heading).filter(p=>requestedPlatforms.includes(p));
    const candidates=peers.flatMap(card=>{
      if(!eligible(card))return [];
      const title=titleOf(card), body=byId.get(card.contentSlots!.body??'')?.text??'';
      if(!title)return [];
      const exact=platforms.length===1?exactEcosystemMaterial(title,pool.filter(i=>materialEcosystem(i)===platforms[0]),heading):undefined;
      const logos=pool.filter(i=>/^lib-(logos|more-logos|software-logos|it|developer-icons)-/.test(i.libraryItemId)
        && normalizeLibraryName(i.name)===normalizeLibraryName(title));
      const id=exact?.libraryItemId ?? (logos.length===1?logos[0].libraryItemId:undefined)
        ?? (exactOnly?undefined:resolve(title,false)??detailRole(body,pool));
      return id && poolIds.has(id) && nativeAssetFitsIntent(id,request,title)?[{card,id}]:[];
    });
    const illustrated=peers.filter(c=>c.contentSlots?.artwork.length).length;
    // Respect text-only groups unless artwork was requested.
    if(!illustrated && (!wantsArtwork || candidates.length!==peers.length))continue;
    for(const {card,id} of candidates)add(card,id);
  }
  return patches;
}
