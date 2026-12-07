import type {LLMMessage} from './aiService';
import {streamCompositionTurn} from './nativeCompositionTurn';
import type {LLMRuntimeConfig} from './requestModelConfig';
import type {DesignLibraryItem} from '@/lib/excalidraw/library/metadata';
import {parseCompositionPlan,type CompositionPlan} from '@/lib/excalidraw/composition/plan';
import {compositionPlanPrompt} from './nativeCompositionPrompts';
import {nativeCompositionGuidance} from './nativeCompositionGuidance';
import {nativeGenerationTimeoutMs,type ReasoningEffort} from '@/lib/shared/reasoning';
import {compositionHistory,type CompositionRequestContext} from './nativeCompositionContext';
import {nativeCompositionSchemas} from './nativeCompositionResponseFormat';
import {trackedLibraryTool,nativeLibraryTools} from './nativeLibraryTools';
import type {ModelTool} from './modelTools';
import {productCandidateInScope,requestedMaterialEcosystems} from '@/lib/excalidraw/library/productScope';
import {materialScopeText} from '@/lib/excalidraw/library/materialScopeText';
import {experienceOutputLimit} from './experience/modelPolicy';

const instructions=`先用一两句话向用户说明本图的布局和主要关系，再调用工具；不复述请求，不输出内部思考。说明使用日常语言，不提view、column、grid、JSON、工具或内部字段。最后调用submit_composition_plan提交完整规划。
素材库是可用的图形库，由你根据图中对象判断复用，不要求用户指定素材。程序会按你规划的depiction概念、同义词和identity自动匹配本地素材；名称明确时可直接提交规划，无需先查询。需要发现或确认具体图形时再调用search_library，把最多6个准确名词集中到一次查询；一次未匹配就直接自绘，不换一组泛词反复查询。requestedLibraries仅限定用户已指定的平台，不把通用组件擅自换成某个品牌。已知具体ID可用get_library_items确认，最多2次查库。采用具体产品时把准确名称写入identity；可复用图案用auto和非空depiction.object，明确自绘用draw。没有合适图案的抽象能力用文字表达，不必给每个节点画装饰。`;
function validatePlan(value:unknown):CompositionPlan{
  const plan=parseCompositionPlan(value);
  if(!plan.view||!plan.arrangement)throw Error('规划须明确view（视角、重点、边界、抽象层次）及arrangement（relations或listed）');
  return plan;
}

/** Library results stay in the same planning conversation before its one
 * final composition. No separate discovery planner or provider is created. */
export async function planNativeComposition(prompt:string,config:LLMRuntimeConfig,library:DesignLibraryItem[],
  reasoningEffort:ReasoningEffort,signal:AbortSignal,context:CompositionRequestContext){
  const scope=materialScopeText(context.intentPrompt||prompt);
  const requestedLibraries=requestedMaterialEcosystems(scope);
  const relevantProducts=library.filter(item=>productCandidateInScope(item,scope)===true).slice(0,16).map(item=>item.name);
  const messages:LLMMessage[]=[{role:'system',content:compositionPlanPrompt+'\n\n'+nativeCompositionGuidance(context.intentPrompt||prompt,'generate')+'\n'+instructions},
    {role:'user',content:JSON.stringify({request:prompt,conversation:compositionHistory(context,prompt),libraryItemsAvailable:library.length,
      ...(requestedLibraries.length?{requestedLibraries}:{}),
      ...(relevantProducts.length?{matchingProductIcons:relevantProducts}:{})})}];
  const submit:ModelTool={type:'function',function:{name:'submit_composition_plan',description:'Submit the complete plan with view, arrangement, subjects, groups, roots and relations.',parameters:nativeCompositionSchemas().plan}};
  let lookups=0,repairs=0;
  for(let step=0;step<6;step++){
    signal.throwIfAborted();
    const tools=library.length&&lookups<2&&repairs===0?[...nativeLibraryTools,submit]:[submit];
    const result=await streamCompositionTurn(messages,config,{signal,reasoningEffort,maxTokens:reasoningEffort==='none'?7000:(experienceOutputLimit() ?? 16000),
      useProviderOutputLimit:true,timeoutMs:nativeGenerationTimeoutMs(reasoningEffort),includeUsage:true,tools},context.onPlanningEvent);
    if(!result.toolCalls?.length){
      try{return validatePlan(JSON.parse(result.content));}
      catch(error){
        if(repairs++)throw error;
        messages.push(result.assistantMessage||{role:'assistant',content:result.content},{role:'user',content:`修正规划格式或引用，保留主体及真实关系：${error instanceof Error?error.message:'规划不完整'}。调用submit_composition_plan提交完整规划。`});
        continue;
      }
    }
    messages.push(result.assistantMessage||{role:'assistant',content:result.content,tool_calls:result.toolCalls});
    for(const call of result.toolCalls){
      let output:unknown;
      try{
        const args=JSON.parse(call.function.arguments);
        if(call.function.name==='submit_composition_plan'){
          if(result.toolCalls.length!==1)throw Error('完成规划须单独提交，不能与查库同时调用');
          return validatePlan(args);
        }
        if(lookups>=2||repairs>0)throw Error('查库达到上限，请基于已有资料完成规划');
        lookups++;
        output=trackedLibraryTool(call.function.name,args,library,context.onLibraryTool);
      }catch(error){
        if(call.function.name!=='submit_composition_plan'&&tools.length===1)throw error;
        if(call.function.name==='submit_composition_plan'&&repairs++)throw error;
        output={error:(error instanceof Error?error.message:'工具参数无效').slice(0,1600)};
      }
      messages.push({role:'tool',tool_call_id:call.id,content:JSON.stringify(output)});
    }
  }
  throw Error('规划工具调用达到上限，当前画布已保留');
}
