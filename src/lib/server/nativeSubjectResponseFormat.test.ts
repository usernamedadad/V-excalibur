import {expect,it} from 'vitest';
import {nativeSubjectResponseFormat,nativeSubjectPatchResponseFormat} from './nativeSubjectResponseFormat';
it('uses the supported structured envelope for subjects rather than the scene envelope',()=>{
 const result=nativeSubjectResponseFormat({apiKey:'fixture',baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1',modelId:'qwen3.8-max',maxTokens:8000});
 expect(result.type).toBe('json_schema');
 if(result.type==='json_schema')expect(result.json_schema.schema.required).toEqual(['families','composition','relationships']);
});
it('requires each exact missing subject key rather than asking the model to regenerate its plan',()=>{
 const result=nativeSubjectPatchResponseFormat({apiKey:'fixture',baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1',modelId:'qwen3.8-max',maxTokens:8000},['订单服务','订单库']);
 if(result.type!=='json_schema')throw Error('Expected structured output');
 expect(result.json_schema.schema.required).toEqual(['订单服务','订单库']);
 expect(Object.keys(result.json_schema.schema.properties as object)).toEqual(['订单服务','订单库']);
});
it('preserves ordinary JSON mode on other configured providers',()=>{
 expect(nativeSubjectResponseFormat({apiKey:'fixture',baseUrl:'https://example.test/v1',modelId:'custom',maxTokens:8000})).toEqual({type:'json_object'});
});
