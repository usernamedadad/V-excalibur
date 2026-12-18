'use client';
import {loadSkeletonFonts} from '@/lib/converter/loadSkeletonFonts';
import {instantiateLibrary} from '../library/instantiate';
import type {NativeSkeleton} from '../native/protocol';
import type {SceneElement} from '../native/design';
import {subjectAnchor,subjectGroup,type CompositionPlan} from './plan';
import {layoutComposition,type Box} from './layout';
import {compositionRoutes,compositionPorts,compositionBinding} from './routing';
import {placeArtwork,subjectArtwork} from './artwork';
import {observeNativeConversion} from '../native/observation';
import {compositionStyles} from './styles';
import {wrapMeasuredText} from './textMeasure';
import {arrowWithPath} from '../native/routingCandidates';
import {elementContent} from '../native/elementContent';

type TextMeasurement={width:number;height:number;text:string};
const stableSeed=(id:string)=>[...id].reduce((n,c)=>(Math.imul(n,31)+c.charCodeAt(0))&0x7fffffff,17);

/** A single compiler owns measured placement and routing. Model artwork uses
 * local coordinates; the legacy geometry/region inference passes do not run. */
export class NativeCompositionRenderer {
  private library=new Map<string,Promise<SceneElement[]>>();
  private version=new Map<string,{key:string;version:number;nonce:number}>();
  async render(plan:CompositionPlan,changes:Iterable<NativeSkeleton>,final:boolean):Promise<SceneElement[]>{
    const api=await import('@excalidraw/excalidraw');
    const raw=[...changes];
    api.convertToExcalidrawElements([{type:'text',x:0,y:0,text:'Aa中文',fontFamily:5}]);
    await loadSkeletonFonts([...raw,...plan.subjects.map(s=>({type:'text',text:s.name+s.description,fontFamily:5})),
      ...plan.groups.map(g=>({type:'text',text:g.title+(g.description||''),fontFamily:5})),{type:'text',text:plan.title,fontFamily:5}],api.FONT_FAMILY);
    const texts=new Map<string,TextMeasurement>();
    const measure=(text:string,size:number,maxWidth:number):TextMeasurement=>{
      const key=JSON.stringify([text,size,maxWidth]);if(texts.has(key))return texts.get(key)!;
      const natural=(value:string)=>api.convertToExcalidrawElements([{type:'text',x:0,y:0,text:value,fontSize:size,fontFamily:5}])[0];
      const wrapped=wrapMeasuredText(text,maxWidth,value=>Number(natural(value).width));
      const fitted=natural(wrapped);
      const value={width:Number(fitted.width),height:Number(fitted.height),text:String((fitted as unknown as SceneElement).text)};
      texts.set(key,value);return value;
    };
    const layout=layoutComposition(plan,measure),styles=compositionStyles(plan),source:Record<string,unknown>[]=[],metadata=new Map<string,object>();
    const textTargets=new Map<string,Record<string,unknown>>();
    const text=(id:string,value:string,box:Box,size:number,color:string,groupIds:string[]=[])=>{
      const measured=measure(value,size,box.width);
      const target={x:box.x,y:box.y,width:box.width,height:measured.height,text:measured.text,originalText:value,textAlign:'center',autoResize:false};
      textTargets.set(id,target);source.push({id,type:'text',...target,fontSize:size,fontFamily:5,strokeColor:color,groupIds});
    };
    for(const group of plan.groups.filter(g=>g.role==='scope')){
      const box=layout.groups.get(group.id)!,style=styles.get(group.id)!;
      source.push({id:subjectAnchor(group.id),type:'rectangle',...box,roundness:{type:3},roughness:plan.spacing==='open'?1.25:.7,strokeWidth:1.2,
        strokeColor:group.appearance==='none'?'transparent':style.strokeColor,backgroundColor:group.appearance==='none'?'transparent':style.backgroundColor,fillStyle:'solid'});
      metadata.set(subjectAnchor(group.id),{nativeScope:{id:group.id,children:group.children}});
      if(group.title)text(`nc-heading-${group.id}`,group.title,layout.headings.get(group.id)!,17,group.style?.textColor||style.strokeColor);
      if(group.description)text(`nc-note-${group.id}`,group.description,layout.notes.get(group.id)!,13,style.textColor);
    }
    for(const subject of plan.subjects){
      const placed=layout.subjects.get(subject.id)!,style=styles.get(subject.id)!,groupIds=[subjectGroup(subject.id)],card=subject.presentation==='card'||subject.presentation==='bar';
      source.push({id:subjectAnchor(subject.id),type:'rectangle',...placed.anchor,roundness:{type:3},roughness:.65,strokeWidth:1.25,
        strokeColor:card?style.strokeColor:'transparent',backgroundColor:card?style.backgroundColor:'transparent',fillStyle:'solid',groupIds});
      metadata.set(subjectAnchor(subject.id),{nativeSubject:{id:subject.id,name:subject.name,kind:subject.kind,ownerId:subject.ownerId,role:'subject',features:subject.depiction.features}});
      text(`nc-caption-${subject.id}`,subject.name,placed.caption,18,style.textColor,groupIds);
      if(placed.description)text(`nc-description-${subject.id}`,subject.description,placed.description,13,style.textColor,groupIds);
    }
    let scene=api.convertToExcalidrawElements(source as never,{regenerateIds:false}) as unknown as SceneElement[];
    scene=scene.map(e=>textTargets.has(e.id)?{...e,...textTargets.get(e.id)}:e);
    const artwork:SceneElement[]=[];
    for(const subject of plan.subjects){
      if(!subject.depiction.object)continue;
      const parts:SceneElement[]=[];
      const sketches=subjectArtwork(raw,subject.id,subject.name),artboard=sketches.find(e=>e.artworkBounds)?.artworkBounds;
      for(const sketch of sketches){
        const element={...sketch};delete element.artworkBounds;
        if(element.type==='library'){
          const key=JSON.stringify(element);if(!this.library.has(key))this.library.set(key,instantiateLibrary(element,{businessCaption:true}));
          parts.push(...structuredClone(await this.library.get(key)!));
        }else{
          // A local icon's internal label must fit its shape, rather than let
          // the SDK enlarge a small component and disrupt the entire motif.
          const {label,...shape}=element;
          const values=api.convertToExcalidrawElements([{...shape,fontFamily:5,roughness:element.roughness??.7}] as never,
            {regenerateIds:false}) as unknown as SceneElement[];
          parts.push(...values.map(e=>{
            if(e.type!=='text')return e;
            if(!element.width)return {...e,x:element.x,y:element.y};
            const wrapped=measure(element.text||'',element.fontSize??20,element.width);
            return {...e,x:element.x,y:element.y,text:wrapped.text,originalText:element.text,
              width:element.width,height:wrapped.height,autoResize:false};
          }));
          if(label?.text.trim()){
            const font=label.fontSize??14,metrics=measure(label.text,font,Infinity);
            const closed=Number(element.width)>0&&Number(element.height)>0;
            const scale=closed?Math.min(1,Math.max(1,element.width!-6)/metrics.width,Math.max(1,element.height!-4)/metrics.height):1;
            const content=api.convertToExcalidrawElements([{id:`${element.id}__label`,type:'text',x:0,y:0,
              text:label.text,fontSize:font*scale,fontFamily:5,strokeColor:label.strokeColor||element.strokeColor||plan.ink}] as never,
              {regenerateIds:false})[0] as unknown as SceneElement;
            parts.push({...content,x:closed?element.x+(element.width!-Number(content.width))/2:element.x,
              y:closed?element.y+(element.height!-Number(content.height))/2:element.y-Number(content.height)-3,groupIds:element.groupIds});
          }
        }
      }
      if(!parts.length)continue;
      const visible=parts.filter(p=>p.opacity!==0&&!(p.strokeColor==='transparent'&&p.backgroundColor==='transparent'));
      const bounds=artboard?[0,0,artboard.width,artboard.height]:api.getCommonBounds((visible.length?visible:parts) as never);
      if(!bounds.every(Number.isFinite))throw Error(`图案尺寸无效：${subject.name}`);
      artwork.push(...placeArtwork(parts,bounds,layout.subjects.get(subject.id)!.art,subject.id));
    }
    scene.push(...artwork);
    const ports=compositionPorts(plan,layout),routes=compositionRoutes(plan,layout,ports,measure);
    // Supplying start/end to the SDK skeleton constructor recomputes arrow
    // contacts from its own geometry. Bind the native arrow after construction
    // so the measured path and the editable endpoint references agree.
    const connectors=api.convertToExcalidrawElements(routes.map(route=>({...route,start:undefined,end:undefined})) as never,
      {regenerateIds:false}) as unknown as SceneElement[];
    const byId=new Map(scene.map(e=>[e.id,e])),routeById=new Map(routes.map(e=>[e.id,e]));
    for(const relation of plan.relations){
      const id=`nc-edge-${relation.id}`,index=connectors.findIndex(e=>e.id===id),route=routeById.get(id),pair=ports.get(relation.id)!;
      if(index<0||!route?.points)continue;
      const arrow:SceneElement=arrowWithPath(connectors[index],route.points.map(([x,y])=>[route.x+x,route.y+y]));
      arrow.startBinding=compositionBinding(pair.start);arrow.endBinding=compositionBinding(pair.end);
      connectors[index]=arrow;
      for(const endpoint of [pair.start,pair.end]){
        const target=byId.get(subjectAnchor(endpoint.id))!;
        const references=(target.boundElements as {id:string;type:string}[]|null)||[];
        target.boundElements=[...references,{id,type:'arrow'}];
      }
    }
    for(const s of routes.filter(e=>e.type==='text')){
      const i=connectors.findIndex(e=>e.id===s.id);
      if(i>=0)connectors[i]={...connectors[i],x:s.x,y:s.y,width:s.width!,height:s.height!,fontFamily:5};
    }
    for(const relation of plan.relations)metadata.set(`nc-edge-${relation.id}`,{nativeRelation:relation});
    scene.push(...connectors);
    if(plan.title){
      const width=Math.max(layout.width-64,measure(plan.title,34,Infinity).width+4);
      const box={x:(layout.width-width)/2,y:20,width,height:48};
      const label=api.convertToExcalidrawElements([{id:'nc-title',type:'text',x:32,y:20,text:plan.title,fontSize:34,fontFamily:5}] as never,{regenerateIds:false})[0] as unknown as SceneElement;
      scene.push({...label,...box,height:Number(label.height),textAlign:'center',autoResize:false,strokeColor:plan.ink});
      metadata.set('nc-title',{nativeComposition:plan});
    }else if(scene.length)metadata.set(scene[0].id,{...metadata.get(scene[0].id),nativeComposition:plan});
    scene=scene.map(e=>({...e,customData:{...e.customData as object,...metadata.get(e.id)}}));
    scene=api.restoreElements(scene as never,null) as unknown as SceneElement[];
    for(const e of scene){
      const key=elementContent(e);
      const old=this.version.get(e.id),changed=old?.key!==key;
      const value={key,version:(old?.version||0)+(changed?1:0),nonce:(old?.nonce||1)+(changed?1:0)};
      this.version.set(e.id,value);e.version=value.version;e.versionNonce=value.nonce;
      if(!(e.customData as {autoFlowLibrary?:unknown}|undefined)?.autoFlowLibrary)e.seed=stableSeed(e.id);
    }
    observeNativeConversion('final',scene,final);
    return scene;
  }
}
