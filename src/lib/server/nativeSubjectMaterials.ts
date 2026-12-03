import {callLLMText} from './aiService';
import type {LLMRuntimeConfig} from './requestModelConfig';
import type {DesignLibraryItem} from '@/lib/excalidraw/library/metadata';
import {selectSubjectMaterials,type SubjectMaterialChoice} from '@/lib/excalidraw/library/subjectMaterials';
import {nativeSubjectResponseFormat,nativeSubjectPatchResponseFormat} from './nativeSubjectResponseFormat';
import {nativeSubjectMaterialInstructions as instruction} from './nativeSubjectMaterialInstructions';
import {subjectPlanSchema,missingSubjectNames,mergeMissingSubjects,type SubjectPlan} from './nativeSubjectPlan';
import {coordinateSubjectRelationships} from './nativeSubjectRelationships';

/** Two deliberate phases: meaning first; local subject-level lookup second.
 * The planning model never receives stock names that could bias its subject. */
export async function prepareSubjectMaterials(prompt:string,pool:DesignLibraryItem[],config:LLMRuntimeConfig,signal:AbortSignal){
  try{
    const messages=[{role:'system',content:instruction},{role:'user',content:JSON.stringify({request:prompt})}];
    let plan:SubjectPlan|undefined;
    for(let attempt=0;attempt<2;attempt++){
      const result=await callLLMText(messages,config,
        {signal,reasoningEffort:'none',maxTokens:4000,timeout:45000,transportAttempts:1,responseFormat:nativeSubjectResponseFormat(config)});
      try{plan=subjectPlanSchema.parse(JSON.parse(result.content));break;}
      catch(error){
        if(attempt)return;
        const reason=error instanceof Error?error.message:'方案结构不完整';
        messages.push({role:'assistant',content:result.content},{role:'user',content:`方案尚不能用于绘图：${reason}。这是唯一一次方案修正。保留原请求全部主体与关系，返回完整根对象families/composition/relationships，所有关系端点必须已列为主体或明确范围；补齐具体图形需求，不输出图元、坐标或库存ID。`});
      }
    }
    if(!plan)return;
    const missing=missingSubjectNames(plan);
    if(missing.length){
      if(messages.length>2)return;
      const result=await callLLMText([{role:'system',content:instruction},
        {role:'user',content:JSON.stringify({request:prompt,existingPlan:plan,missingSubjects:missing,
          task:'只补充missingSubjects，逐项以原名称为根对象键，值含kind/depiction/queries/family/treatment/coordination。每项写具体图形需求，归入合适现有家族或新家族；不返回families/composition/relationships，不改已有主体和关系。'})}],config,
        {signal,reasoningEffort:'none',maxTokens:4000,timeout:45000,transportAttempts:1,responseFormat:nativeSubjectPatchResponseFormat(config,missing)});
      plan=mergeMissingSubjects(plan,missing,result.content);
    }
    const choices:SubjectMaterialChoice[]=plan.families.flatMap((family,familyIndex)=>family.subjects.map((subject,index)=>{
      const value={...subject,family:family.name,groupId:`af-subject-${familyIndex+1}-${index+1}`,informational:family.treatment==='informational'};
      return {...value,items:selectSubjectMaterials(value,pool,prompt)};
    }));
    const ids=new Set(choices.flatMap(c=>c.items.map(i=>i.libraryItemId)));
    return {plan,drawingRelationships:coordinateSubjectRelationships(plan,prompt),choices,library:pool.filter(i=>ids.has(i.libraryItemId))};
  }catch(error){
    signal.throwIfAborted();
    if(error instanceof Error&&'status' in error&&[401,403,429].includes(Number(error.status)))throw error;
  }
}
export function subjectMaterialsForDrawing(value:NonNullable<Awaited<ReturnType<typeof prepareSubjectMaterials>>>){
  const assignments=value.choices.map(({items,...subject})=>({...subject,allowedLibraryItemIds:items.map(i=>i.libraryItemId)}));
  return `绘制前已明确的主体与表达：${JSON.stringify({...value.plan,relationships:value.drawingRelationships})}\n逐主体素材检索结果：${JSON.stringify(assignments)}\n原始用户要求优先。素材只可用于其检索结果所属的主体，不得借用别组的图案换标题。每个 type:library 元素的 groupIds 必须包含对应 af-subject-* groupId；首个 af-subject-* 标记须对应素材本身；数据库自己的数据主体标记在外层服务标记之前。这是主体归属标记，不是元素ID，不能用作children或连线端点。空allowedLibraryItemIds表示自绘该主体的具体识别特征，不能擅造库存ID；information主体用清楚文字。素材名称和实际身份始终保留，groupId只是表示它属于哪个主体。用已有普通原生图元绘制，不引入额外组合格式。先组织完整模块、实际数据归属和层内小架构，再给必要关系留短通道。关系若含members，是这些明确成员共同依赖同一资源的等价范围表达；画出可见分组或共享总线、标清覆盖成员，用一个准确短连接表达，不再重画逐成员重复扇线。其他关系保留具体端点与方向；不能把范围误写为相邻层相连。数据库可以同形复用。图案、标题、职责、数据要有清楚的局部读序，不能靠标题替不贴切图案解释含义。`;
}
