/** Provider quotas count every outbound attempt, across models and browsers.
 * OpenRouter's daily window is UTC; the site's visitor allowance stays Beijing time. */
export const providerQuotaScript = `
local providerDay=tostring(math.floor(now/86400000))
local function providerQuotaField(account)
 return 'provider-calls:'..providerDay..':'..(account.accountGroup or account.id)
end
local function recentProviderCalls(account)
 local recent={}
 local history=get('provider-minute:'..(account.accountGroup or account.id),{})
 for _,at in ipairs(history) do if at>now-60000 then table.insert(recent,at) end end
 return recent
end
local function providerQuotaError(account)
 if account.dailyCallLimit and get(providerQuotaField(account),0)>=account.dailyCallLimit then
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
 return nil
end
`;
