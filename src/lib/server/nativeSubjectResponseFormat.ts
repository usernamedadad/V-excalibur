import {nativeResponseFormat} from './nativeResponseFormat';
import type {LLMRuntimeConfig} from './requestModelConfig';
import type {LLMResponseFormat} from './aiService';

/** Reuse the already supported provider capability; other endpoints keep JSON
 * mode. Enforce the small planning envelope, not a coordinate/layout template. */
export function nativeSubjectResponseFormat(config:LLMRuntimeConfig):LLMResponseFormat{
  if(nativeResponseFormat(config,'generate').type!=='json_schema')return {type:'json_object'};
  const text={type:'string'};
  return {type:'json_schema',json_schema:{name:'native_subject_plan',strict:false,schema:{type:'object',additionalProperties:false,
    required:['families','composition','relationships'],properties:{
      families:{type:'array',items:{type:'object',required:['name','treatment','coordination','subjects'],properties:{
        name:text,treatment:{type:'string',enum:['illustrated','informational','objects']},coordination:text,
        subjects:{type:'array',items:{type:'object',required:['name','kind','depiction','queries'],properties:{
          name:text,kind:{type:'string',enum:['object','capability','resource']},depiction:text,
          queries:{type:'array',items:text},identity:text},additionalProperties:false}}},additionalProperties:false}},
      composition:text,relationships:{type:'array',items:{type:'object',required:['from','to','type'],
        properties:{from:text,to:text,type:text,direction:text},additionalProperties:false}},
    }}}};
}

export function nativeSubjectPatchResponseFormat(config:LLMRuntimeConfig,names:string[]):LLMResponseFormat{
  if(nativeResponseFormat(config,'generate').type!=='json_schema')return {type:'json_object'};
  const text={type:'string'};
  const subject={type:'object',additionalProperties:false,required:['kind','depiction','queries','family','treatment','coordination'],properties:{
    kind:{type:'string',enum:['object','capability','resource']},depiction:text,queries:{type:'array',items:text},identity:text,
    family:text,treatment:{type:'string',enum:['illustrated','informational','objects']},coordination:text}};
  return {type:'json_schema',json_schema:{name:'native_subject_patch',strict:false,schema:{type:'object',additionalProperties:false,
    required:names,properties:Object.fromEntries(names.map(name=>[name,subject]))}}};
}
