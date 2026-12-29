import { DEFAULT_EXPERIENCE_MODEL, DEFAULT_EXPERIENCE_PRICING } from './models';
import { providerQuotaScript } from './providerQuotaScript';
/** All monetary amounts are integer micro-yuan. Redis TIME is the only clock authority. */
export const ledgerScript = `
local key=KEYS[1]
local a=cjson.decode(ARGV[1])
local cfg=a.config
local time=redis.call('TIME')
local now=tonumber(time[1])*1000.0+math.floor(tonumber(time[2])/1000)
local day=tostring(math.floor((now+28800000)/86400000))
-- Convert Redis's Beijing-local epoch day to a calendar month without OS time APIs.
local z=tonumber(day)+719468
local era=math.floor(z/146097)
local doe=z-era*146097
local yoe=math.floor((doe-math.floor(doe/1460)+math.floor(doe/36524)-math.floor(doe/146096))/365)
local year=yoe+era*400
local doy=doe-(365*yoe+math.floor(yoe/4)-math.floor(yoe/100))
local mp=math.floor((5*doy+2)/153)
local month=mp+(mp<10 and 3 or -9)
if month<=2 then year=year+1 end
local billingMonth=string.format('%04d-%02d',year,month)
local function get(field,fallback)
 local v=redis.call('HGET',key,field)
 if v then return cjson.decode(v) end
 return fallback
end
local function set(field,value) redis.call('HSET',key,field,cjson.encode(value)) end
local function inc(field,n) return redis.call('HINCRBY',key,field,n) end
${providerQuotaScript}
local function spentField(account)
 local legacy='spent:'..account.id
 if account.budgetPeriod~='monthly' then return legacy end
 local field=legacy..':'..billingMonth
 local marker='monthly-migration:'..account.id
 if not redis.call('HGET',key,marker) then
  local before=get(legacy,0)
  if before>0 then set(field,get(field,0)+before) end
  set(marker,billingMonth)
 end
 return field
end
local networkQuota=cfg.ipDailyRequests and cfg.ipDailyRequests>0
local networkConcurrency=cfg.ipConcurrency and cfg.ipConcurrency>0
local network=networkQuota and get('networkDaily',{day=day,counts={}}) or {day=day,counts={}}
if network.day~=day then network={day=day,counts={}} end
local function networkRequests() return network.counts[a.ip] or 0 end
local user=get('u:'..a.uid,{})
local function personalRequests()
 if user.requestDay==day then return user.requests or 0 end
 return 0
end
local tasks=get('active',{})
local alive={}
for _,id in ipairs(tasks) do
 local t=get('t:'..id,{})
 if t.deadline and t.deadline>now then table.insert(alive,id)
 else
  if t.state=='queued' or t.state=='ready' then t.state='expired';set('t:'..id,t) end
  if t.state=='running' then inc('stats:abandoned',1);t.state='abandoned';set('t:'..id,t) end
 end
end
tasks=alive
set('active',tasks)
local function reply(extra)
 extra.enabled=cfg.enabled
 extra.dailyRequests=get('requests:'..day,0)
 extra.dailyRequestLimit=cfg.dailyRequests
 extra.globalRemaining=math.max(0,cfg.dailyRequests-extra.dailyRequests)
 extra.personalDailyRequests=personalRequests()
 extra.personalDailyLimit=cfg.personalDailyRequests
 extra.remaining=math.max(0,cfg.personalDailyRequests-extra.personalDailyRequests)
 if networkQuota and a.ip then
  extra.networkRemaining=math.max(0,cfg.ipDailyRequests-networkRequests())
 end
 local hasQuota=cfg.enabled and extra.remaining>0 and extra.globalRemaining>0 and extra.networkRemaining~=0
 local daily=get('daily:'..day,0)
 local function canUse(model)
  if not hasQuota or model.textCost>0 and daily+model.textCost>cfg.dailyBudget then return false end
  for _,account in ipairs(cfg.accounts) do
   local allowed=not model.accountIds
   for _,id in ipairs(model.accountIds or {}) do if id==account.id then allowed=true;break end end
   if allowed and account.expiresAt>now and providerAvailable(account) and (model.textCost==0 or get(spentField(account),0)+model.textCost<=account.budget) then return true end
  end
  return false
 end
 extra.available=canUse({textCost=cfg.cost})
 if a.op=='status' and cfg.models then
  extra.modelAvailability={}
  extra.available=false
  for _,model in ipairs(cfg.models) do
   local available=canUse(model)
   extra.modelAvailability[model.id]=available
   if available then extra.available=true end
  end
 end
 return cjson.encode(extra)
end
if a.op=='status' then return reply({}) end
if a.op=='inspect' then
 local running=0;local queued=0;local ready=0
 for _,id in ipairs(tasks) do
  local state=get('t:'..id,{}).state
  if state=='running' then running=running+1 elseif state=='queued' then queued=queued+1 elseif state=='ready' then ready=ready+1 end
 end
 return reply({running=running,queued=queued,ready=ready})
end
if a.op=='enqueue' then
 if not cfg.enabled then return reply({error='体验暂未开放，请配置自己的模型'}) end
 if networkQuota and not a.ip then return reply({error='无法验证网络来源'}) end
 if networkQuota and networkRequests()>=cfg.ipDailyRequests then return reply({error='当前网络今日共享次数已达上限，请明天再试或使用自有 API'}) end
 if get('requests:'..day,0)>=cfg.dailyRequests then return reply({error='全站今日免费请求已达上限，请明天再试或配置自己的模型'}) end
 if personalRequests()>=cfg.personalDailyRequests then return reply({error='你今天的免费请求已达上限，请明天再试或配置自己的模型'}) end
 local old=get('t:'..a.id,{})
 if old.uid then
  if old.uid~=a.uid or old.target~=a.target or (old.modelId or 'deepseek-v4.1-flash')~=(a.model and a.model.id or '${DEFAULT_EXPERIENCE_MODEL}') then return reply({error='请求标识冲突'}) end
  return reply({state=old.state})
 end
 for _,id in ipairs(tasks) do
  local t=get('t:'..id,{})
  if t.uid==a.uid then return reply({error='已有请求正在处理，请等待或取消'}) end
 end
 local queued=0
 for _,id in ipairs(tasks) do if get('t:'..id,{}).state=='queued' then queued=queued+1 end end
 if #tasks>=20+cfg.globalConcurrency or queued>=20 then return reply({error='当前排队人数较多，请稍后重试'}) end
 local model=a.model or {id='${DEFAULT_EXPERIENCE_MODEL}',textCost=cfg.cost,imageCost=cfg.imageCost,inputRate=${DEFAULT_EXPERIENCE_PRICING.inputRate},outputRate=${DEFAULT_EXPERIENCE_PRICING.outputRate}}
 if a.target=='image' and not model.imageCost then return reply({error='当前共享模型不支持图片输入'}) end
 local cost=a.target=='image' and model.imageCost or model.textCost
 if cost>0 and get('daily:'..day,0)+cost>cfg.dailyBudget then return reply({error='今日体验预算不足，请明天再试或配置自己的模型'}) end
 local chosen=nil;local least=nil;local quotaProblem=nil
 for _,account in ipairs(cfg.accounts) do
  local allowed=not model.accountIds
  for _,id in ipairs(model.accountIds or {}) do if id==account.id then allowed=true;break end end
  if allowed and account.expiresAt>now then quotaProblem=quotaProblem or providerQuotaError(account) end
  if allowed and account.expiresAt>now and providerAvailable(account) and (cost==0 or get(spentField(account),0)+cost<=account.budget) then
   local load=0
   for _,id in ipairs(tasks) do if get('t:'..id,{}).account==account.id then load=load+1 end end
   if not least or load<least then chosen=account;least=load end
  end
 end
 if not chosen then return reply({error=quotaProblem or '免费体验预算已用完或已到期，请配置自己的模型'}) end
 local attempts='attempts:'..day..':'..a.uid
 if get(attempts,0)>=100 then return reply({error='今日提交过于频繁，请稍后重试'}) end
 set(attempts,get(attempts,0)+1)
 local t={uid=a.uid,ip=a.ip,target=a.target,account=chosen.id,accountGroup=chosen.accountGroup or chosen.id,cost=cost,modelId=model.id,inputRate=model.inputRate,outputRate=model.outputRate,state='queued',deadline=now+60000}
 set('t:'..a.id,t);table.insert(tasks,a.id);set('active',tasks)
 return reply({state='queued'})
end
local t=get('t:'..a.id,{})
if t.uid~=a.uid then return reply({error='体验请求不存在'}) end
if a.op=='cancel' and (t.state=='queued' or t.state=='ready') then
 t.state='cancelled';t.deadline=now;set('t:'..a.id,t);return reply({state=t.state})
end
if a.op=='poll' and t.state=='queued' then
 local global=0;local account=0;local earlier=0;local networkActive=0
 local networkLoads={}
 for _,id in ipairs(tasks) do
  local other=get('t:'..id,{})
  if (other.state=='ready' or other.state=='running') and other.ip then
   networkLoads[other.ip]=(networkLoads[other.ip] or 0)+1
  end
 end
 for _,id in ipairs(tasks) do
  local other=get('t:'..id,{})
  if other.state=='ready' or other.state=='running' then
   global=global+1;if (other.accountGroup or other.account)==(t.accountGroup or t.account) then account=account+1 end
   if t.ip and other.ip==t.ip then networkActive=networkActive+1 end
  elseif id~=a.id and other.state=='queued' and (other.accountGroup or other.account)==(t.accountGroup or t.account) then
   if other.deadline<t.deadline and (not networkConcurrency or not other.ip or (networkLoads[other.ip] or 0)<cfg.ipConcurrency) then earlier=earlier+1 end
  end
 end
 if global<cfg.globalConcurrency and account<cfg.accountConcurrency and earlier==0 and (not networkConcurrency or networkActive<cfg.ipConcurrency) then t.state='ready';t.deadline=now+15000;set('t:'..a.id,t) end
 return reply({state=t.state})
end
if a.op=='begin' then
 if not cfg.enabled or t.state~='ready' or t.target~=a.target or (t.modelId or 'deepseek-v4.1-flash')~=(a.modelId or '${DEFAULT_EXPERIENCE_MODEL}') then return reply({error='请求已过期或已执行，请重试'}) end
 if t.ip and (not a.ip or t.ip~=a.ip) then return reply({error='网络来源已变化，请重新提交'}) end
 if networkQuota and networkRequests()>=cfg.ipDailyRequests then return reply({error='当前网络今日共享次数已达上限，请明天再试或使用自有 API'}) end
 local account=nil
 for _,entry in ipairs(cfg.accounts) do if entry.id==t.account then account=entry end end
 if not account or account.expiresAt<=now then return reply({error='体验额度已暂停'}) end
 local quotaProblem=providerQuotaError(account)
 if quotaProblem then return reply({error=quotaProblem}) end
 -- Queued tasks can survive a deployment that changes this account to call limits.
 if account.totalCallLimit then t.cost=0 end
 local accountSpentField=spentField(account)
 local spent=get(accountSpentField,0)
 local cost=t.cost or cfg.cost
 local daily=get('daily:'..day,0)
 local requests=get('requests:'..day,0)
 if requests>=cfg.dailyRequests then return reply({error='全站今日免费请求已达上限，请明天再试或配置自己的模型'}) end
 if personalRequests()>=cfg.personalDailyRequests then return reply({error='你今天的免费请求已达上限，请明天再试或配置自己的模型'}) end
 if cost>0 and spent+cost>account.budget then return reply({error='免费体验预算已用完，请配置自己的模型'}) end
 if cost>0 and daily+cost>cfg.dailyBudget then return reply({error='今日体验额度已用完，请稍后再试或配置自己的模型'}) end
 if not user.active then user.active=true;inc('stats:active_credentials',1) end
 local nextPersonal=personalRequests()+1
 user.requestDay=day;user.requests=nextPersonal;set('u:'..a.uid,user)
 if networkQuota then network.counts[a.ip]=networkRequests()+1;set('networkDaily',network) end
 set(accountSpentField,spent+cost)
 set('daily:'..day,daily+cost)
 inc('requests:'..day,1)
 inc('stats:dispatched',1)
 local duration=math.min(cfg.requestTimeoutMs or 240000,math.max(1,tonumber(a.timeoutMs) or cfg.requestTimeoutMs or 240000))
 t.state='running';t.deadline=now+duration+15000
 t.meteringVersion=a.meteringVersion;t.billingDay=day;t.accountSpentField=accountSpentField;t.dailySpentField='daily:'..day;t.reserved=cost;t.attempts=0
 t.providerLimited=account.dailyCallLimit~=nil
 set('t:'..a.id,t)
 return reply({state=t.state,account=account.id,modelId=t.modelId or 'deepseek-v4.1-flash'})
end
if a.op=='attempt' and t.state~='running' then return reply({error='体验请求已结束或过期，请重新提交'}) end
if a.op=='attempt' and t.state=='running' then
 if not t.accountSpentField or not t.dailySpentField then return reply({error='体验请求需要重新提交'}) end
 local providerAccount=nil
 for _,entry in ipairs(cfg.accounts) do if entry.id==t.account then providerAccount=entry end end
 if not providerAccount or providerAccount.expiresAt<=now then return reply({error='体验额度已暂停'}) end
 if t.cost>0 and day~=t.billingDay then return reply({error='请求跨日，请重新提交'}) end
 local nextSpent=nil;local nextDaily=nil
 if (t.attempts or 0)>0 then
  if (t.cost>0 or not providerAccount.totalCallLimit) and day~=t.billingDay then return reply({error='请求跨日，请重新提交'}) end
  local account=nil
  for _,entry in ipairs(cfg.accounts) do if entry.id==t.account then account=entry end end
  if not account or account.expiresAt<=now or spentField(account)~=t.accountSpentField then return reply({error='体验额度已暂停'}) end
  nextSpent=get(t.accountSpentField,0)+t.cost
  nextDaily=get(t.dailySpentField,0)+t.cost
  if t.cost>0 and (nextSpent>account.budget or nextDaily>cfg.dailyBudget) then return reply({error='体验预算不足，无法继续重试'}) end
 end
 local quotaError=reserveProviderCall(providerAccount)
 if quotaError then return reply({error=quotaError}) end
 if nextSpent then set(t.accountSpentField,nextSpent);set(t.dailySpentField,nextDaily);t.reserved=t.reserved+t.cost end
 t.attempts=(t.attempts or 0)+1;set('t:'..a.id,t)
 return reply({state=t.state,attempt=t.attempts})
end
if a.op=='usage' and t.state=='running' then
 if type(a.promptTokens)~='number' or type(a.completionTokens)~='number' or a.promptTokens<0 or a.completionTokens<0 or a.promptTokens+a.completionTokens<=0 then return reply({state=t.state}) end
 t.usageCosts=t.usageCosts or {}
 t.usageTokens=t.usageTokens or {}
 local index=a.attempt or math.max(1,t.attempts or 0)
 if type(index)~='number' or index%1~=0 or index<1 or index>(t.attempts or 0) then return reply({state=t.state}) end
 local attempt=string.format('%.0f',index)
 if t.usageComplete and t.usageComplete[attempt] then return reply({state=t.state}) end
 local previous=t.usageTokens[attempt] or {prompt=0,completion=0}
 if a.promptTokens<previous.prompt or a.completionTokens<previous.completion then
  t.usageInvalid=t.usageInvalid or {};t.usageInvalid[attempt]=true;set('t:'..a.id,t)
  return reply({state=t.state})
 end
 local promptDelta=a.promptTokens-previous.prompt;local completionDelta=a.completionTokens-previous.completion
 t.usageTokens[attempt]={prompt=a.promptTokens,completion=a.completionTokens}
 local oldCost=t.usageCosts[attempt] or 0
 local newCost=math.ceil(a.promptTokens*(t.inputRate or 2)+a.completionTokens*(t.outputRate or 8))
 t.usageCosts[attempt]=newCost
 -- Only server-observed terminal usage releases the reservation, once per provider call.
 if a.complete==true and t.cost>0 and t.target~='image' and t.reserved and not (t.usageInvalid and t.usageInvalid[attempt]) then
  t.usageComplete=t.usageComplete or {};t.usageComplete[attempt]=true
  local adjustment=newCost-t.cost
  inc(t.accountSpentField,adjustment);inc(t.dailySpentField,adjustment);t.reserved=t.reserved+adjustment
 end
 set('t:'..a.id,t)
 inc('stats:prompt_tokens',promptDelta);inc('stats:completion_tokens',completionDelta)
 inc('measured:'..t.account,newCost-oldCost)
 return reply({state=t.state})
end
if a.op=='settle' and t.state=='running' then
 -- Explicitly finished before any provider attempt: no money left the service.
 if t.cost>0 and (t.attempts or 0)==0 and t.reserved then
  inc(t.accountSpentField,-t.reserved);inc(t.dailySpentField,-t.reserved)
  t.finalCost=0
 end
 -- Refund the user's personal daily allowance on failed runs so system/model
 -- failures don't drain their quota; financial spend, global caps and abuse
 -- attempt ceilings remain strictly enforced.
 local refundedPersonal=false
 if a.outcome=='failed' and user.requestDay==t.billingDay then
  user.requests=math.max(0,(user.requests or 0)-1);set('u:'..a.uid,user)
  refundedPersonal=true
 end
 -- A free request rejected before its first upstream call used no drawing allowance.
 if t.providerLimited and (t.attempts or 0)==0 then
  if not refundedPersonal and user.requestDay==t.billingDay then user.requests=math.max(0,(user.requests or 0)-1);set('u:'..a.uid,user) end
  inc('requests:'..t.billingDay,-1)
  if networkQuota and day==t.billingDay and t.ip then network.counts[t.ip]=math.max(0,(network.counts[t.ip] or 0)-1);set('networkDaily',network) end
 end
 -- Image inputs have separate pricing. Missing usage stays conservatively reserved.
 if t.cost>0 and t.target~='image' and t.reserved and (t.attempts or 0)>0 then
  local final=0
  for attempt=1,t.attempts do
   local key=tostring(attempt)
   local measured=(t.meteringVersion~=2 and a.outcome=='succeeded' or t.usageComplete and t.usageComplete[key]) and not (t.usageInvalid and t.usageInvalid[key]) and t.usageCosts and t.usageCosts[key]
   final=final+(measured or t.cost)
  end
  local adjustment=final-t.reserved
  if adjustment~=0 then inc(t.accountSpentField,adjustment);inc(t.dailySpentField,adjustment) end
  t.finalCost=final
 end
 t.state=a.outcome;t.deadline=now;set('t:'..a.id,t)
 inc('stats:'..a.outcome,1)
 return reply({state=t.state})
end
return reply({state=t.state})
`;
