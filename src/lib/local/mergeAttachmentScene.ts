import type { ProjectRecord } from '../shared/types';
import {remapNativeMotionData} from '../svgMotion/remap';
import {nativeMotion,nativeMotionMembers} from '../svgMotion/native';
type Scene = NonNullable<ProjectRecord['excalidrawData']>;
/** Namespace imported IDs and place the complete group beside surviving content. */
export function mergeAttachmentScene(current: Scene, incoming: Scene): Scene {
  const previous = current.elements || [], imported = incoming.elements || [];
  if (!imported.length || previous.length+imported.length > 10_000) throw new Error('图片内容为空或画布已满');
  const visible = previous.filter(element => !element.isDeleted);
  const x = visible.length ? Math.max(...visible.map(element => Number(element.x)+Number(element.width)))+48 : 40;
  const y = visible.length ? Math.min(...visible.map(element => Number(element.y))) : 40;
  const minX = Math.min(...imported.map(element => Number(element.x))), minY = Math.min(...imported.map(element => Number(element.y)));
  if (![x,y,minX,minY].every(Number.isFinite)) throw new Error('导入图片的坐标无效');
  const prefix = crypto.randomUUID(), ids = new Map(imported.map(element => [element.id,crypto.randomUUID()]));
  const remapId=(id:string)=>{
    if(!ids.has(id))ids.set(id,crypto.randomUUID());
    return ids.get(id)!;
  };
  const motionData=(element:typeof imported[number])=>{
    const data=element.customData as Record<string,unknown>;
    const subject=element as Parameters<typeof nativeMotion>[0];
    const members=nativeMotion(subject)?[...nativeMotionMembers(subject.id,imported as typeof subject[])].filter(id=>id!==subject.id):undefined;
    // Freeze the original subject before adding the batch's outer editor group.
    return remapNativeMotionData({...data,...members?{vexMotionMembers:members}:{}},remapId);
  };
  const remapBinding = (binding:unknown) => {
    if (!binding || typeof binding !== 'object') return binding;
    const value = binding as {elementId?:string};
    return {...value,elementId:ids.get(value.elementId) || value.elementId};
  };
  const elements = imported.map(element => ({...element,id:ids.get(element.id),x:Number(element.x)+x-minX,y:Number(element.y)+y-minY,
    customData:element.customData && typeof element.customData === 'object' ? {
      ...motionData(element),
      ...('autoFlowLibrary' in element.customData ? {autoFlowLibrary:{
        ...(element.customData.autoFlowLibrary as Record<string,unknown>),
        instanceId:typeof (element.customData.autoFlowLibrary as {instanceId?:string}).instanceId==='string'
          ?remapId((element.customData.autoFlowLibrary as {instanceId:string}).instanceId):undefined,
      }} : {}),
    } : element.customData,
    groupIds:[...((element.groupIds as string[]) || []).map(remapId),prefix],
    frameId:ids.get(element.frameId) || null,containerId:ids.get(element.containerId) || null,
    startBinding:remapBinding(element.startBinding),endBinding:remapBinding(element.endBinding),
    boundElements:(element.boundElements as {id:string;type:string}[] | undefined)?.map(bound=>({...bound,id:ids.get(bound.id) || bound.id})) || null,
  }));
  if (Object.keys(incoming.files || {}).some(id => id in (current.files || {}))) throw new Error('导入文件标识冲突');
  return {...current,elements:[...previous,...elements],files:{...current.files,...incoming.files}};
}
