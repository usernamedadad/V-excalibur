import { timingSafeEqual } from 'node:crypto';
import { LEDGER_KEY, experienceLedger } from '@/lib/server/experience/ledger';
import { redisCommand } from '@/lib/server/experience/redis';
import { experienceConfig } from '@/lib/server/experience/config';

export async function GET(request:Request) {
  const secret=process.env.EXPERIENCE_ADMIN_TOKEN || '';
  const received=request.headers.get('authorization')?.replace(/^Bearer /,'') || '';
  if (secret.length<32 || Buffer.byteLength(secret)!==Buffer.byteLength(received)
    || !timingSafeEqual(Buffer.from(secret),Buffer.from(received))) return Response.json({message:'无权访问'},{status:401});
  try {
    const fields=await redisCommand<string[]>(['HGETALL',LEDGER_KEY]);
    const aggregates:Record<string,number>={};
    for (let index=0;index<fields.length;index+=2) {
      if (/^(stats:|spent:|liability:|daily:|requests:|measured:)/.test(fields[index])) aggregates[fields[index]]=Number(fields[index+1]);
    }
    const day=Math.floor((Date.now()+28_800_000)/86_400_000);
    const diagFields=await redisCommand<string[]>(['HGETALL',`autoflow:experience:diag-counts:v1:${day}`]).catch(()=>[] as string[]);
    const todayFailures:Record<string,number>={};
    for (let index=0;index<diagFields.length;index+=2) {
      todayFailures[diagFields[index]]=Number(diagFields[index+1]);
    }
    const config=experienceConfig();
    const queue=await experienceLedger('inspect','operator');
    return Response.json({enabled:config.enabled,unit:'micro-CNY',dailyRequestLimit:config.dailyRequests,
      personalDailyLimit:config.personalDailyRequests,concurrency:{perAccount:config.accountConcurrency,total:config.globalConcurrency,waiting:20,waitSeconds:60},aggregates,todayFailures,queue,
      accounts:config.accounts.map(({id,budget,expiresAt})=>({id,budget,expiresAt}))},{headers:{'Cache-Control':'no-store'}});
  } catch {return Response.json({message:'统计暂不可用'},{status:503});}
}
