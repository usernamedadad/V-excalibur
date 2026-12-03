import type {CompositionPlan} from '@/lib/excalidraw/composition/plan';
import type {CompositionStyle} from '@/lib/excalidraw/composition/styles';
import {subjectArtworkSize} from '@/lib/excalidraw/composition/artwork';

export interface CompositionRequestContext {
  onPlanningEvent?:(event:import('@/lib/excalidraw/native/protocol').NativeEvent)=>void;
  onLibraryTool?:(event:import('@/lib/shared/libraryActivity').LibraryToolEvent)=>void;
  intentPrompt?:string;
  conversation?:Array<{role:'user'|'assistant';content:string}>;
}

export function compositionHistory(context:CompositionRequestContext,request:string){
  return context.conversation?.slice(-6).filter(message=>message.content.trim()!==request.trim()
    &&message.content.trim()!==context.intentPrompt?.trim());
}

/** Read-only whole-picture context for a local drawing task. It does not grant
 * that task authority to add subjects, alter the graph, or borrow another stock. */
export function compositionDrawingContext(plan:CompositionPlan,styles:ReadonlyMap<string,CompositionStyle>){
  return {readOnly:true,title:plan.title,view:plan.view,direction:plan.direction,
    subjects:plan.subjects.map(subject=>({id:subject.id,name:subject.name,object:subject.depiction.object,
      presentation:subject.presentation,ownerId:subject.ownerId,style:styles.get(subject.id),
      artworkArea:subjectArtworkSize(subject.presentation)})),
    groups:plan.groups.map(group=>({id:group.id,role:group.role,children:group.children})),
    relations:plan.relations.map(({from,to,kind})=>({from,to,kind}))};
}
