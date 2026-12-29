import { NativeSceneDecoder } from '@/lib/excalidraw/native/sceneStream';
import { NativeDesign } from '@/lib/excalidraw/native/design';
import { skeletonSchema } from '@/lib/excalidraw/native/protocol';
import { extractSceneJson } from './nativeConversation';

export const IMAGE_NATIVE_RULES = 'Mandatory image reconstruction contract: return one JSON object {"action":"create","note":"short description","title":"diagram title","elements":[...]}. availableLibraryItems is empty. Never emit type:"library" or libraryItemId, including guessed icon names. Draw visible icons using native primitives. Every children, frameId and connector reference must name an actual emitted element; bound label text does not create a separate child ID. Do not invent missing artwork.';

export class NativeImageDraftError extends Error {
  constructor(message='模型返回的图形数据不完整，请重试；附件已保留') { super(message); }
}

function decode(content:string,title:string,tolerant=false) {
  const extracted = extractSceneJson(content) ?? content.trim();
  const object=JSON.parse(extracted);
  // A bare primitive list is unambiguously a new image drawing. Only add
  // transport metadata; retain every primitive and validate it normally.
  const source=Array.isArray(object)?JSON.stringify({action:'create',note:'根据参考图片重绘',title,elements:object}):extracted;
  const records=new NativeSceneDecoder(true, new Set(), true, tolerant).feed(source,true);
  if(records.find(record=>record.type==='action')?.action!=='create')throw new Error('图片重绘必须使用 create');
  const design=new NativeDesign([],[],[]);
  for (const record of records) {
    if (record.type === 'upsert' && tolerant) {
      const elements = record.elements.map(element => element.type === 'library'
        ? skeletonSchema.parse({ id: element.id, type: 'rectangle', x: element.x, y: element.y,
          width: Math.max(Number(element.width) || 120, 120), height: Math.max(Number(element.height) || 56, 56),
          emphasis: 'peer', ...(element.name ? { label: { text: element.name } } : {}) })
        : element);
      design.accept({ type: 'upsert', elements });
      continue;
    }
    if (record.type === 'finish' && tolerant) {
      design.salvage(record.title);
      continue;
    }
    design.accept(record);
  }
  design.assertComplete();
  if(!design.changes.size)throw new Error('图片图形列表为空');
  return tolerant ? [
    { type: 'action' as const, action: 'create' as const },
    { type: 'note' as const, text: '根据参考图片重绘' },
    ...[...design.changes.values()].map(element => ({ type: 'upsert' as const, elements: [element] })),
    { type: 'finish' as const, title: design.title || title },
  ] : records;
}

/** Correct one complete but invalid model draft, keeping the original image as context.
 * Falls back to salvaging valid elements on the final pass before failing. */
export async function validateImageDraft(content:string,correct:(reason:string)=>Promise<string>,title='图片重绘') {
  try{return decode(content,title,false);}
  catch(error){
    // Propagate provider/abort errors from correct() directly; only catch decode errors.
    const revised=await correct(error instanceof Error?error.message.slice(0,500):'Invalid native scene');
    try{return decode(revised,title,true);}
    catch{
      try { return decode(content,title,true); } catch { throw new NativeImageDraftError(); }
    }
  }
}
