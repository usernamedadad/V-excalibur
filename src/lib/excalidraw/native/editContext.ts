import type { SceneElement } from "./design";
import {currentComposition,type NativeCompositionDocument} from '../composition/document';
import {nativeMotion} from '@/lib/svgMotion/native';

const designFields = ["id", "type", "x", "y", "width", "height", "text", "fontSize", "fontFamily",
  "textAlign", "verticalAlign", "strokeColor", "backgroundColor", "fillStyle", "strokeWidth", "strokeStyle",
  "roughness", "opacity", "angle", "roundness", "groupIds", "frameId", "name", "points", "startArrowhead", "endArrowhead"];

/** Excalidraw expands a stock into native strokes; preserve its actual part
 * membership and provenance without sending SDK state or the source pack. */
type LibraryEditInstance={instanceId:string;libraryItemId:string;anchorId?:string;elementIds:string[]};
function libraryEditInstances(visible:SceneElement[]){
  const instances=new Map<string,LibraryEditInstance>();
  for(const element of visible){
    const data=(element.customData as {autoFlowLibrary?:{instanceId?:unknown;libraryItemId?:unknown}}|undefined)?.autoFlowLibrary;
    if(typeof data?.instanceId!=='string'||typeof data.libraryItemId!=='string')continue;
    const key=JSON.stringify([data.instanceId,data.libraryItemId]);
    const instance:LibraryEditInstance=instances.get(key)||{instanceId:data.instanceId,libraryItemId:data.libraryItemId,elementIds:[]};
    instance.elementIds.push(element.id);
    if(element.id===data.instanceId)instance.anchorId=element.id;
    instances.set(key,instance);
  }
  return [...instances.values()];
}

/** Model context is a view of the actual scene, never a replacement stored document. */
export function nativeEditContext(scene: SceneElement[],composition?:NativeCompositionDocument|null) {
  const visible = scene.filter(element => !element.isDeleted);
  const readOnlyElements = visible.filter(element => element.type === "image")
    .map(({ id, type, x, y, width, height, groupIds, frameId }) => ({ id, type, x, y, width, height, groupIds, frameId }));
  const currentScene = visible.filter(element => element.type !== "image").map(element => {
    const value: Record<string, unknown> = Object.fromEntries(designFields.filter(field => element[field] !== undefined)
      .map(field => [field, element[field]]));
    const motion=nativeMotion(element);
    if(motion)value.motion=motion;
    if (element.type === "text") {
      const original = element.originalText;
      const normalize = (text: unknown) => String(text ?? "").replace(/\s/g, "");
      // Prefer unwrapped text, but never resurrect stale text from an older edit.
      value.text = typeof original === "string" && normalize(original) === normalize(element.text) ? original : element.text;
    }
    const start = element.startBinding as { elementId?: string } | null;
    const end = element.endBinding as { elementId?: string } | null;
    if (start?.elementId) value.start = { id: start.elementId };
    if (end?.elementId) value.end = { id: end.elementId };
    if (element.type === "frame") value.children = visible.filter(child => child.frameId === element.id).map(child => child.id);
    return value;
  });
  const boundLabels = visible.filter(element => element.type === "text" && element.containerId)
    .map(element => ({ textId: element.id, shapeId: element.containerId }));
  const nativeComposition=currentComposition(scene,composition),libraryInstances=libraryEditInstances(visible);
  return { currentScene, boundLabels, readOnlyElements,
    ...(libraryInstances.length?{libraryInstances}:{}),...(nativeComposition?{nativeComposition}:{}) };
}
