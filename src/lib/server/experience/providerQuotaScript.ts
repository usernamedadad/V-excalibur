/** Provider quotas count every outbound attempt, across models and browsers.
 * OpenRouter's daily window is UTC; the site's visitor allowance stays Beijing time. */
export const providerQuotaScript = `
local providerDay=tostring(math.floor(now/86400000))
local function providerQuotaField(account)
 local window=account.dailyCallTimezone=='beijing' and day or providerDay
 return 'provider-calls:'..window..':'..(account.accountGroup or account.id)
end
local function providerTotalField(account)
 return 'provider-total:'..(account.accountGroup or account.id)
end
-- Seed lifetime counting once from the retained historical ledger. All later calls
-- increment these counters atomically; key rotation and deployments never reset them.
local function initializeProviderTotal(account)
 if not account.totalCallLimit then return end
 local marker='provider-total-migration:'..(account.accountGroup or account.id)
 if get(marker,false) then return end
 local cursor='0';local total=0;local today=0;local seen={}
 local function countTask(raw)
  local task=cjson.decode(raw)
  if task.account~=account.id and task.accountGroup~=(account.accountGroup or account.id) then return end
  total=total+(task.attempts or 0)
  if tonumber(task.billingDay)==tonumber(day) then today=today+(task.attempts or 0) end
 end
 repeat
  local page=redis.call('HSCAN',key,cursor,'MATCH','t:*','COUNT',200);cursor=page[1]
  for i=2,#page[2],2 do
   local field=page[2][i-1]
   if not seen[field] then seen[field]=true;countTask(page[2][i]) end
  end
 until cursor=='0'
 set(providerTotalField(account),math.max(total,get(providerTotalField(account),0)))
 set(providerQuotaField(account),math.max(today,get(providerQuotaField(account),0)))
 set(marker,true)
end
local function recentProviderCalls(account)
 local recent={}
 local history=get('provider-minute:'..(account.accountGroup or account.id),{})
 for _,at in ipairs(history) do if at>now-60000 then table.insert(recent,at) end end
 return recent
end
local function providerQuotaError(account)
 initializeProviderTotal(account)
 if account.totalCallLimit and get(providerTotalField(account),0)>=account.totalCallLimit then
  return '共享模型累计调用次数已用完，请配置自己的模型'
 end
 if account.dailyCallLimit and get(providerQuotaField(account),0)>=account.dailyCallLimit then
  if account.totalCallLimit then return '共享模型今日调用次数已用完，请明天再试或使用自有 API' end
  return '免费模型今日调用次数已用完，请明天再试或使用自有 API'
 end
 if account.minuteCallLimit and #recentProviderCalls(account)>=account.minuteCallLimit then
  return '免费模型请求较多，请稍后再试'
 end
 return nil
end
local function providerAvailable(account)
 return not providerQuotaError(account)
end
local function reserveProviderCall(account)
 local problem=providerQuotaError(account)
 if problem then return problem end
 if account.minuteCallLimit then
  local field='provider-minute:'..(account.accountGroup or account.id)
  local recent=recentProviderCalls(account)
  table.insert(recent,now);set(field,recent)
 end
 if account.dailyCallLimit then inc(providerQuotaField(account),1) end
 if account.totalCallLimit then inc(providerTotalField(account),1) end
 return nil
end
`;
