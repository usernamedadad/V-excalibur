import {z} from "zod";
import {validateLlmBaseUrl} from "./validation";
import {customOutputTokenLimit} from "./outputTokenBudget";
import { modelProtocolShape, type ModelProtocolConfig } from "../shared/modelProtocol";
import { optionalOutputTokens } from '../shared/outputTokens';
export interface LLMRuntimeConfig extends ModelProtocolConfig {apiKey:string;modelId:string;maxTokens:number;maxOutputTokens?:number}
const schema=z.object({apiKey:z.string().trim().min(1).max(4096),baseUrl:z.string().trim().min(1).max(2048),modelId:z.string().trim().min(1).max(200),maxOutputTokens:optionalOutputTokens,...modelProtocolShape}).strict();
export function assertLocalRequest(request:Request) {
  const origin=request.headers.get("origin");
  const url=new URL(request.url),host=request.headers.get("host")||url.host;
  // Next.js can reconstruct request.url with localhost behind a proxy/dev server.
  // Compare with the HTTP authority the browser actually addressed.
  if(request.headers.get("sec-fetch-site")==="cross-site")throw new Error("CROSS_ORIGIN_REQUEST");
  if(origin) {
    let source:URL;try{source=new URL(origin);}catch{throw new Error("CROSS_ORIGIN_REQUEST");}
    if(source.host!==host||!/^https?:$/.test(source.protocol))throw new Error("CROSS_ORIGIN_REQUEST");
  }
}
export function resolveLlmConfig(request:Request):LLMRuntimeConfig {
  assertLocalRequest(request);
  let parsed;
  try{parsed=schema.safeParse(JSON.parse(decodeURIComponent(request.headers.get("x-autoflow-model")||"")));}
  catch{throw new Error("LLM_CONFIG_REQUIRED");}
  if(!parsed.success)throw new Error("LLM_CONFIG_REQUIRED");
  const baseUrl=validateLlmBaseUrl(parsed.data.baseUrl);
  if(!baseUrl)throw new Error("INVALID_MODEL_CONFIG");
  return{...parsed.data,baseUrl,maxTokens:customOutputTokenLimit(parsed.data.modelId,parsed.data.maxOutputTokens)};
}
