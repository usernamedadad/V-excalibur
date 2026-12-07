import { assertLocalRequest } from '@/lib/server/requestModelConfig';
import { requestErrorResponse } from '@/lib/server/request';
import { experienceLedger, ExperienceError } from '@/lib/server/experience/ledger';
import { newVisitor, visitorId } from '@/lib/server/experience/identity';
import { assertExperienceRate, experienceIpHash } from '@/lib/server/experience/requestLimits';

import { experienceConfig } from '@/lib/server/experience/config';

export const runtime = 'nodejs';
export async function GET(request:Request) {
  try {
    assertLocalRequest(request);
    const config = experienceConfig();
    if (!config.enabled) return Response.json({enabled:false,available:false,models:[]},{headers:{'Cache-Control':'no-store'}});
    let id=visitorId(request);
    if (!id) await assertExperienceRate(request, 'identity');
    await assertExperienceRate(request, 'read');
    const visitor=id ? undefined : newVisitor(request);id ||= visitor!.id;
    const status=await experienceLedger('status',id,{ip:experienceIpHash(request)});
    const activeAccounts = config.accounts.filter(account => account.expiresAt > Date.now());
    const models = config.models.filter(model => activeAccounts.some(account => !model.accountIds || model.accountIds.includes(account.id)))
      .map(({id,label,imageCost,supportsThinking,fixedThinking},index) => ({id,label,supportsImage:imageCost!==undefined,
        ...(supportsThinking ? {supportsThinking:true} : {}),...(fixedThinking ? {fixedThinking} : {}),isDefault:index===0,
        available:status.modelAvailability?.[id] ?? status.available}));
    return Response.json({...status,models},{headers:{'Cache-Control':'no-store',...(visitor ? {'Set-Cookie':visitor.cookie} : {})}});
  } catch(error) {
    return requestErrorResponse(error) || Response.json({message:error instanceof ExperienceError ? error.message : '体验服务暂不可用，可使用自己的模型配置'}, {status:error instanceof ExperienceError ? 429 : 503,headers:{'Cache-Control':'no-store'}});
  }
}
