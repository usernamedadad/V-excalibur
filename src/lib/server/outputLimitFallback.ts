import { readBoundedBody } from './boundedBody';
import type { ParameterMap } from '../shared/modelProtocol';

/** Only explicit output/context budget rejections justify another provider call. */
export function retryOutputLimit(status: number, detail: string, requested?: number): number | undefined {
  if (![400, 422].includes(status) || !requested) return;
  const context = detail.match(/maximum context length (?:is|of)\s*(\d+)/i);
  const input = detail.match(/(\d+) (?:of text input|in the messages|tokens from the input|input tokens)/i);
  // Do not guess remaining capacity when the provider omits input consumption.
  if (context && !input) return;
  const output = detail.match(/model limit of\s*(\d+)/i)
    ?? detail.match(/max_\w*tokens[^\n]*?>\s*(\d+), which is the maximum/i)
    ?? detail.match(/at most\s*(\d+) completion tokens/i)
    ?? detail.match(/max_\w*tokens[^\n]*?expected a value (?:<=|\\u003c=)\s*(\d+)/i)
    ?? detail.match(/Range of max_tokens should be \[1,\s*(\d+)\]/i);
  const ceiling = context ? Number(context[1]) - Number(input![1]) - 1024 : output ? Number(output[1]) : undefined;
  const fallback = ceiling ?? (/max_\w*tokens/i.test(detail) && /exceed|maximum|too (?:large|high)|upper (?:bound|limit)|out of range/i.test(detail) ? 16_000 : undefined);
  if (fallback && Number.isSafeInteger(fallback) && fallback >= 1024 && fallback < requested) return fallback;
}

/** One retry for the whole compatibility negotiation, before any successful stream. */
export function outputLimitSender(initialLimit: number | undefined, signal: AbortSignal,
  send: (parameters: ParameterMap, limit: number | undefined) => Promise<Response>,
  state = { retried: false }) {
  let limit = initialLimit;
  return async (parameters: ParameterMap): Promise<Response> => {
    signal.throwIfAborted();
    const response = await send(parameters, limit);
    if (state.retried || ![400, 422].includes(response.status)) return response;
    const bytes = await readBoundedBody(response.body, 65_536, signal);
    const detail = new TextDecoder().decode(bytes);
    const next = retryOutputLimit(response.status, detail, limit);
    // Anthropic's explicit thinking allowance must still fit inside max_tokens.
    const thinking = parameters.thinking as { type?: string; budget_tokens?: number } | undefined;
    if (!next || thinking?.type === 'enabled' && typeof thinking.budget_tokens === 'number' && thinking.budget_tokens >= next) {
      return new Response(bytes, { status: response.status, statusText: response.statusText, headers: response.headers });
    }
    signal.throwIfAborted();
    state.retried = true;
    limit = next;
    return send(parameters, limit);
  };
}
