import type { LLMResponseFormat } from './aiService';
import type { LLMRuntimeConfig } from './requestModelConfig';
import sceneFormat from './nativeSceneResponseFormat.json';

// A typed scene boundary matters after tool calls: JSON mode alone may return
// a valid catalogue array instead of a drawing. Keep geometry/styles open.
export function nativeResponseFormat(config: Pick<LLMRuntimeConfig, 'baseUrl' | 'modelId'>,
  mode: 'generate' | 'edit', replySupported = false): LLMResponseFormat {
  const host = new URL(config.baseUrl).hostname;
  const alibaba = host === 'dashscope.aliyuncs.com' || host.endsWith('.maas.aliyuncs.com');
  const supported=config.modelId==='qwen3.8-max'||config.modelId==='qwen4-max';
  if (!alibaba || !supported || mode==='edit'&&config.modelId!=='qwen4-max') return { type: 'json_object' };
  const schema=structuredClone(sceneFormat.json_schema);
  if(mode==='edit'||replySupported)schema.schema.properties.elements.minItems=0;
  if(replySupported)schema.schema.properties.action.enum.push('reply');
  return { type: 'json_schema', json_schema:schema };
}
