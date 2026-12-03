import type {LLMResponseFormat} from './aiService';
import type {LLMRuntimeConfig} from './requestModelConfig';
import {nativeResponseFormat} from './nativeResponseFormat';

export function nativeCompositionSchemas(){
  const text={type:'string'},strings={type:'array',items:text};
  const style={type:'object',additionalProperties:false,properties:{strokeColor:text,backgroundColor:text,textColor:text}};
  const track={type:'integer',minimum:0,maximum:11},span={type:'integer',minimum:1,maximum:12};
  const grid={type:'array',items:{type:'object',additionalProperties:false,required:['id','row','column'],
    properties:{id:text,row:track,column:track,rowSpan:span,columnSpan:span}}};
  const side={type:'string',enum:['left','right','top','bottom']};
  const subject={type:'object',additionalProperties:false,required:['id','name','kind','depiction','presentation','description'],properties:{
    id:text,name:text,kind:{type:'string',enum:['object','capability','resource']},
    depiction:{type:'object',required:['object','description','queries','features'],additionalProperties:false,
      properties:{object:text,concept:text,source:{type:'string',enum:['auto','draw']},description:text,queries:strings,features:strings}},
    presentation:{type:'string',enum:['illustration','card','bar','text']},description:text,ownerId:text,identity:text,style,
  }};
  const plan={type:'object',additionalProperties:false,required:['title','direction','view','arrangement','subjects','groups','roots','relations'],properties:{
    title:text,direction:{type:'string',enum:['column','row']},ink:text,accent:text,subjects:{type:'array',items:subject},
    view:{type:'object',additionalProperties:false,required:['kind','focus','boundary','level'],properties:{
      kind:{type:'string',enum:['business','application','deployment','data','interaction']},focus:text,boundary:text,level:text}},
    arrangement:{type:'string',enum:['relations','listed']},
    groups:{type:'array',items:{type:'object',additionalProperties:false,required:['id','title','description','role','direction','appearance','children'],properties:{
      id:text,title:text,description:text,role:{type:'string',enum:['scope','layout']},direction:{type:'string',enum:['row','column']},appearance:{type:'string',enum:['none','outline','tint']},children:strings,style,grid}}},
    roots:strings,grid,relations:{type:'array',items:{type:'object',additionalProperties:false,required:['id','from','to','label','kind','direction'],properties:{
      id:text,from:text,to:text,label:text,kind:{type:'string',enum:['request','data','event','dependency']},direction:{type:'string',enum:['forward','both']},fromSide:side,toSide:side}}},
  }};
  const number={type:'number'};
  const element={type:'object',additionalProperties:false,required:['id','type','x','y'],properties:{
    id:text,type:{type:'string',enum:['rectangle','ellipse','diamond','text','line','arrow','library']},x:number,y:number,width:number,height:number,
    text,fontSize:number,fontFamily:number,libraryItemId:text,strokeColor:text,backgroundColor:text,
    strokeWidth:number,roughness:number,fillStyle:{type:'string',enum:['solid','hachure','cross-hatch']},
    roundness:{type:'object',required:['type'],properties:{type:number},additionalProperties:false},
    points:{type:'array',items:{type:'array',items:number,minItems:2,maxItems:2}},
    label:{type:'object',required:['text'],properties:{text,fontSize:number,fontFamily:number,strokeColor:text},additionalProperties:false},
  }};
  const sketch={type:'object',additionalProperties:false,required:['subjects'],properties:{subjects:{type:'array',items:{type:'object',
    required:['id','elements'],additionalProperties:false,properties:{id:text,
      viewport:{type:'object',required:['width','height'],additionalProperties:false,properties:{width:number,height:number}},
      name:text,elements:{type:'array',items:element},materialReason:text}}}}};
  return {plan,sketch};
}
export function nativeCompositionResponseFormat(config:LLMRuntimeConfig,phase:'plan'|'sketch'):LLMResponseFormat{
  if(nativeResponseFormat(config,'generate').type!=='json_schema')return {type:'json_object'};
  return {type:'json_schema',json_schema:{name:`native_composition_${phase}`,strict:false,schema:nativeCompositionSchemas()[phase]}};
}
