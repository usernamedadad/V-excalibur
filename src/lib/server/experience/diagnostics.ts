import { getRedisClient } from '@/lib/redis';

const stages = ['request', 'reading', 'generating', 'reviewing', 'refining', 'assembling', 'saving', 'material', 'format', 'render', 'save', 'stream', 'content', 'presentation', 'expression'] as const;
const categories = ['unsupported_image', 'invalid_image', 'context_limit', 'model_output', 'provider_auth', 'provider_rate_limit', 'provider_error', 'timeout', 'connection_error', 'stream_interrupted', 'invalid_stream', 'cancelled', 'internal_error'] as const;
export type GenerationStage = typeof stages[number];
const SAFE_CODE = /^[a-z0-9_-]{1,48}$/;
export interface GenerationFailure {
  category: typeof categories[number];
  stage: GenerationStage;
  code?: string;
  resets?: number;
  status?: number;
  termination?: 'provider_eof'|'provider_read'|'response_eof';
}
export function generationStage(value: unknown, fallback: GenerationStage): GenerationStage {
  return stages.includes(value as GenerationStage) ? value as GenerationStage : fallback;
}

/** Classify in memory; never retain provider messages, prompts or diagnostic reasons. */
export function generationFailure(value: unknown, stage: GenerationStage = 'request', status?: number): GenerationFailure {
  const event = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const message = value instanceof Error ? value.message : typeof event.message === 'string' ? event.message : '';
  const diagnostic = event.diagnostic && typeof event.diagnostic === 'object' ? event.diagnostic as Record<string, unknown> : {};
  stage = generationStage(diagnostic.stage, stage);
  const code = typeof event.status === 'number' ? event.status : status;
  let category: GenerationFailure['category'] = 'internal_error';
  if (value instanceof Error && value.name === 'TimeoutError' || /超时|timeout|timed out/i.test(message)) category = 'timeout';
  else if (/超过共享模型处理范围/.test(message)) category = 'context_limit';
  else if (/暂不适合重绘/.test(message)) category = 'unsupported_image';
  else if (/不支持图片输入|图片无法读取|有效图片|图片格式|图片.*4MB/.test(message)) category = 'invalid_image';
  else if (code === 401 || code === 403 || /密钥无效|密钥.*过期|HTTP (401|403)/.test(message)) category = 'provider_auth';
  else if (code === 429 || /模型服务繁忙|请求过于频繁|HTTP 429/.test(message)) category = 'provider_rate_limit';
  else if (/图形数据不完整|模型未完整输出|模型输出被截断|思考阶段已达到服务端输出预算|未能生成有效的 Mermaid|图形结构|连线布局|素材.*不匹配|不可用的素材/.test(message) || ['material', 'format', 'render'].includes(stage)) category = 'model_output';
  else if (/连接提前结束/.test(message)) category = 'stream_interrupted';
  else if (/fetch failed|connect|ECONN|ENOTFOUND|网络|连接失败/i.test(message)) category = 'connection_error';
  else if (/模型.*失败|模型未能|模型服务暂时不可用|HTTP \d{3}/.test(message) || code && code >= 500) category = 'provider_error';
  const rawDiagCode = typeof diagnostic.code === 'string' && SAFE_CODE.test(diagnostic.code) ? diagnostic.code : undefined;
  const diagReason = typeof diagnostic.reason === 'string' ? diagnostic.reason : '';
  const refinedDiagCode = rawDiagCode === 'invalid-scene' && diagReason ? (
    /JSON|括号|嵌套过深|代码块|结构无效|值类型无效|值无效|不完整|未知或重复字段/.test(diagReason) ? 'invalid-scene-json'
      : /元素格式无效|重复元素/.test(diagReason) ? 'invalid-scene-elem'
      : /无效引用|端点不可绑定|通道引用|frameId|内部行|组合内容角色|标签 ID|同一标签/.test(diagReason) ? 'invalid-scene-ref'
      : /区域框/.test(diagReason) ? 'invalid-scene-frame'
      : /未声明生成或修改|选区修改|已有画布|没有生成可显示内容|没有返回可执行的修改|removal-only/.test(diagReason) ? 'invalid-scene-action'
      : 'invalid-scene'
  ) : rawDiagCode;
  const inferredCode = refinedDiagCode ?? (
    /思考阶段已达到服务端输出预算/.test(message) ? 'thinking_budget_exhausted'
      : /模型输出被截断/.test(message) ? 'truncated'
      : /未能生成有效的 Mermaid/.test(message) ? 'mermaid_invalid'
      : undefined
  );
  const t=event.termination;
  return {
    category, stage,
    ...(inferredCode ? { code: inferredCode } : {}),
    ...(category==='stream_interrupted' && (t==='provider_eof'||t==='provider_read')?{termination:t}:{}),
    ...(code && Number.isInteger(code) && code >= 100 && code <= 599 ? { status: code } : {}),
  };
}

export function interruptionFailure(signal: AbortSignal, stage: GenerationStage): GenerationFailure {
  return { category: signal.reason instanceof Error && signal.reason.name === 'TimeoutError' ? 'timeout' : 'cancelled', stage };
}

/** One bounded record per dispatched task, private Redis only, expires after 14 days. */
export async function recordGenerationFailure(task: { taskId: string; modelId: string; target: string; outcome: string }, detail: GenerationFailure, startedAt: number) {
  try {
    if (!/^[a-f0-9-]{36}$/i.test(task.taskId) || !/^[a-zA-Z0-9/_.:-]{1,120}$/.test(task.modelId)) return;
    if (!['excalidraw', 'mermaid', 'image'].includes(task.target) || !['failed', 'cancelled'].includes(task.outcome)) return;
    const now = Date.now();
    const safeCode = typeof detail.code === 'string' && SAFE_CODE.test(detail.code) ? detail.code : undefined;
    const resets = typeof detail.resets === 'number' && Number.isSafeInteger(detail.resets) && detail.resets > 0
      ? Math.min(5, detail.resets) : undefined;
    const record = { taskId: task.taskId, modelId: task.modelId, target: task.target, outcome: task.outcome,
      category: categories.includes(detail.category) ? detail.category : 'internal_error', stage: generationStage(detail.stage, 'request'),
      ...(safeCode ? { code: safeCode } : {}),
      ...(resets ? { resets } : {}),
      ...(detail.status && Number.isInteger(detail.status) && detail.status >= 100 && detail.status <= 599 ? { status: detail.status } : {}),
      ...(detail.category==='stream_interrupted'&&['provider_eof','provider_read','response_eof'].includes(detail.termination||'')?{termination:detail.termination}:{}),
      elapsedMs: Math.max(0, Math.min(3_600_000, Math.round(now - startedAt))), at: new Date(now).toISOString() };
    const redis = getRedisClient();
    await redis.set(`autoflow:experience:diagnostic:v1:${task.taskId}`, JSON.stringify(record), { ex: 14 * 86400, nx: true });
    if (task.outcome === 'failed' && typeof redis.hincrby === 'function') {
      const day = Math.floor((now + 28_800_000) / 86_400_000);
      const bucketKey = `autoflow:experience:diag-counts:v1:${day}`;
      const field = `${record.category}:${safeCode || record.stage}`;
      await redis.hincrby(bucketKey, field, 1).catch(() => {});
      if (typeof redis.expire === 'function') await redis.expire(bucketKey, 14 * 86400).catch(() => {});
    }
  } catch {
    // Diagnostics must never change generation/accounting outcomes. No raw errors in logs.
    console.warn('[generation-diagnostic] write_failed');
  }
}
