import { z } from 'zod';
import { assertLocalRequest } from '@/lib/server/requestModelConfig';
import { readJsonBody, requestErrorResponse } from '@/lib/server/request';
import { visitorId } from '@/lib/server/experience/identity';
import { experienceLedger, ExperienceError } from '@/lib/server/experience/ledger';
import { assertExperienceRate, experienceIpHash } from '@/lib/server/experience/requestLimits';

import { experienceConfig } from '@/lib/server/experience/config';
import { experienceModelId, sharedModelForRequest } from '@/lib/server/experience/models';

const schema=z.object({id:z.string().uuid(),target:z.enum(['excalidraw','mermaid','image']).optional(),modelId:experienceModelId.optional()}).strict();
export async function POST(request:Request) {return action(request,'enqueue');}
export async function GET(request:Request) {return action(request,'poll');}
export async function DELETE(request:Request) {return action(request,'cancel');}
async function action(request:Request,op:string) {
  try {
    assertLocalRequest(request);
    if (op === 'poll' && !experienceConfig().enabled) {
      return Response.json({message:'共享模型暂未开放，请配置自己的模型'},
        {status:503,headers:{'Cache-Control':'no-store'}});
    }
    const uid=visitorId(request);
    if (!uid) return Response.json({message:'浏览器体验凭证已失效，请重试并允许本站 Cookie'},{status:401});
    const input=op==='enqueue' ? await readJsonBody(request,2048) : {id:new URL(request.url).searchParams.get('id')};
    const parsed=schema.safeParse(input);
    if (!parsed.success || (op==='enqueue' && !parsed.data.target)) return Response.json({message:'体验请求格式不正确'},{status:400});
    if (op === 'poll') await assertExperienceRate(request, 'read');
    const {id,target,modelId}=parsed.data;
    const args = {id,target,ip:experienceIpHash(request)};
    if (op === 'enqueue' && target) {
      await assertExperienceRate(request, 'enqueue');
      const selection = sharedModelForRequest(experienceConfig().models, modelId, target);
      if ('error' in selection) return Response.json({message:selection.error},{status:422});
      const result = await experienceLedger(op,uid,{...args,model:selection.model});
      return Response.json(result,{headers:{'Cache-Control':'no-store'}});
    }
    const result=await experienceLedger(op,uid,args);
    return Response.json(result,{headers:{'Cache-Control':'no-store'}});
  } catch(error) {
    return requestErrorResponse(error) || Response.json({message:error instanceof ExperienceError ? error.message : '体验服务暂不可用，请稍后再试'},{status:error instanceof ExperienceError ? 429 : 503,headers:{'Cache-Control':'no-store'}});
  }
}
