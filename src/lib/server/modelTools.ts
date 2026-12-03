import {z} from 'zod';

export interface ModelTool {
  type:'function';
  function:{name:string;description:string;parameters:Record<string,unknown>};
}
const call=z.object({id:z.string().min(1).max(200),type:z.literal('function'),
  function:z.object({name:z.string().min(1).max(100),arguments:z.string().max(300_000)})});
export type ModelToolCall=z.infer<typeof call>;
export const parseModelToolCalls=(value:unknown)=>value===undefined?undefined:z.array(call).min(1).max(8).parse(value);
export interface ToolMessage {
  role:string;content:string|unknown[];reasoning_content?:string;tool_calls?:ModelToolCall[];tool_call_id?:string;providerContent?:unknown[];
}

export function anthropicToolDefinitions(tools?:ModelTool[]){
  return tools?.map(tool=>({name:tool.function.name,description:tool.function.description,input_schema:tool.function.parameters}));
}
export function anthropicToolMessage(message:ToolMessage,content:string|Record<string,unknown>[]){
  if(message.role==='tool')return {role:'user',content:[{type:'tool_result',tool_use_id:message.tool_call_id,content}]};
  if(message.providerContent)return {role:message.role,content:message.providerContent};
  if(!message.tool_calls?.length)return {role:message.role,content};
  const parts=typeof content==='string'?(content?[{type:'text',text:content}]:[]):content;
  return {role:message.role,content:[...parts,...message.tool_calls.map(tool=>({type:'tool_use',id:tool.id,
    name:tool.function.name,input:JSON.parse(tool.function.arguments)}))]};
}
export function anthropicResponseTools(content:unknown[]){
  return content.flatMap(value=>{
    const part=value as {type?:string;id?:string;name?:string;input?:unknown};
    return part.type==='tool_use'?[{id:part.id,type:'function',function:{name:part.name,arguments:JSON.stringify(part.input)}}]:[];
  });
}
