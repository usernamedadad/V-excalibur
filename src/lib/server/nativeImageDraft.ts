import { NativeSceneDecoder } from '@/lib/excalidraw/native/sceneStream';
import { NativeDesign } from '@/lib/excalidraw/native/design';

export const IMAGE_NATIVE_RULES = 'Mandatory image reconstruction contract: return one JSON object {"action":"create","note":"short description","title":"diagram title","elements":[...]}. availableLibraryItems is empty. Never emit type:"library" or libraryItemId, including guessed icon names. Draw visible icons using native primitives. Every children, frameId and connector reference must name an actual emitted element; bound label text does not create a separate child ID. Do not invent missing artwork.';

export class NativeImageDraftError extends Error {
  constructor(message='模型返回的图形数据不完整，请重试；附件已保留') { super(message); }
}

function decode(content:string,title:string) {
  const object=JSON.parse(content);
  // A bare primitive list is unambiguously a new image drawing. Only add
  // transport metadata; retain every primitive and validate it normally.
  const source=Array.isArray(object)?JSON.stringify({action:'create',note:'根据参考图片重绘',title,elements:object}):content;
  const records=new NativeSceneDecoder(true).feed(source,true);
  if(records.find(record=>record.type==='action')?.action!=='create')throw new Error('图片重绘必须使用 create');
  const design=new NativeDesign([],[],[]);
  records.forEach(record=>design.accept(record));design.assertComplete();
  if(!design.changes.size)throw new Error('图片图形列表为空');
  return records;
}

/** Correct one complete but invalid model draft, keeping the original image as context.
 * Never insert a generic substitute or weaken the shared scene validator. */
export async function validateImageDraft(content:string,correct:(reason:string)=>Promise<string>,title='图片重绘') {
  try{return decode(content,title);}
  catch(error){
    const revised=await correct(error instanceof Error?error.message.slice(0,500):'Invalid native scene');
    try{return decode(revised,title);}catch{throw new NativeImageDraftError();}
  }
}
