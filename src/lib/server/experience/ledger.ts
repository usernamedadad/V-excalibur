import { experienceConfig } from './config';
import { ledgerScript } from './ledgerScript';
import { redisCommand } from './redis';

export const LEDGER_KEY = 'autoflow:experience:v1';
export class ExperienceError extends Error {}
export interface ExperienceStatus {
  available:boolean;remaining:number;enabled:boolean;
  personalDailyRequests:number;personalDailyLimit:number;
  dailyRequests:number;dailyRequestLimit:number;globalRemaining:number;
  networkRemaining?:number;
  modelAvailability?: Record<string, boolean>;
  state?:string;account?:string;modelId?:string;error?:string;attempt?:number;
}
export async function experienceLedger(op:string, uid:string, args:Record<string,unknown> = {}) {
  const config=experienceConfig();
  const {models,...policy}=config;
  const safeConfig={...policy,models:op==='status' ? models : undefined,accounts:config.accounts.map(({id,budget,expiresAt,budgetPeriod,accountGroup,dailyCallLimit,minuteCallLimit,totalCallLimit,dailyCallTimezone})=>({id,budget,expiresAt,budgetPeriod,accountGroup,dailyCallLimit,minuteCallLimit,totalCallLimit,dailyCallTimezone}))};
  const result=await redisCommand<string>(['EVAL',ledgerScript,1,LEDGER_KEY,JSON.stringify({op,uid,...args,config:safeConfig})]);
  const status=JSON.parse(result) as ExperienceStatus;
  if (status.error) throw new ExperienceError(status.error);
  return status;
}
