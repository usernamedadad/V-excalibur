import { awaitWithSignal, readBoundedBody } from './boundedBody';
export class ThinkingCompatibilityError extends Error {}

/** Inspect actual reasoning before releasing any visible output. Never save reasoning text. */
function objectHasReasoning(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const data = value as Record<string, any>;
  const usage = data.usage;
  if (Number(usage?.completion_tokens_details?.reasoning_tokens) > 0
    || Number(usage?.output_tokens_details?.reasoning_tokens) > 0 || Number(usage?.reasoning_tokens) > 0) return true;
  if (['thinking', 'redacted_thinking'].includes(data.content_block?.type)) return true;
  const delta = data.choices?.[0]?.delta ?? data.choices?.[0]?.message ?? data.delta;
  if ([delta?.reasoning_content, delta?.reasoning, delta?.type === 'thinking_delta' ? delta.thinking : undefined]
    .some(text => typeof text === 'string' && text.trim().length > 0)) return true;
  if (Array.isArray(delta?.reasoning_details) && delta.reasoning_details.length > 0) return true;
  return Array.isArray(data.content) && data.content.some((part: Record<string, unknown>) =>
    part.type === 'redacted_thinking' || part.type === 'thinking' && typeof part.thinking === 'string' && part.thinking.trim());
}

function frameState(frame: string): 'reasoning' | 'content' | undefined {
  const raw = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
  if (raw === '[DONE]') return 'content';
  let data;
  try { data = JSON.parse(raw); } catch { return undefined; }
  if (objectHasReasoning(data)) return 'reasoning';
  const text = data.choices?.[0]?.delta?.content ?? (data.delta?.type === 'text_delta' ? data.delta.text : undefined);
  return typeof text === 'string' && text.length > 0 ? 'content' : undefined;
}

/** Guard the complete stream, including late reasoning and usage-only frames.
 * Hold partial frames so no reasoning bytes escape before they can be checked. */
function guardThinkingOff(body: ReadableStream<Uint8Array>) {
  const decoder = new TextDecoder(), encoder = new TextEncoder();
  let buffer = '';
  const emit = (frame: string, controller: TransformStreamDefaultController<Uint8Array>) => {
    if (frameState(frame) === 'reasoning') throw new ThinkingCompatibilityError('模型服务仍返回思考内容，未能确认关闭思考；已停止重复请求');
    controller.enqueue(encoder.encode(frame));
  };
  return body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      buffer += decoder.decode(chunk, { stream: true });
      let separator: RegExpExecArray | null;
      while ((separator = /\r?\n\r?\n/.exec(buffer))) {
        const end = separator.index + separator[0].length;
        if (end > 3_000_000) throw new ThinkingCompatibilityError('模型流式响应过大');
        emit(buffer.slice(0, end), controller); buffer = buffer.slice(end);
      }
      if (buffer.length > 3_000_000) throw new ThinkingCompatibilityError('模型流式响应过大');
    },
    flush(controller) { buffer += decoder.decode(); if (buffer) emit(buffer, controller); },
  }));
}

/** Cancellation of this reader stops just this rejected response, not the caller's overall deadline. */
export async function inspectThinkingOff(response: Response, stream: boolean, signal?: AbortSignal): Promise<{ response: Response; reasoning: boolean }> {
  if (!response.body) return { response, reasoning: false };
  if (!stream) {
    const text = signal ? new TextDecoder().decode(await readBoundedBody(response.body, 8388608, signal)) : await response.text();
    let reasoning = false;
    try { reasoning = objectHasReasoning(JSON.parse(text)); } catch { /* Preserve malformed responses for the normal decoder. */ }
    return { response: new Response(text, { status: response.status, headers: response.headers }), reasoning };
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  const decoder = new TextDecoder();
  let buffer = '', size = 0, ended = false, released = false;
  const release = () => { if (!released) { reader.releaseLock(); released = true; } };
  try {
    let state: ReturnType<typeof frameState>;
    while (!state && size < 262144) {
      const chunk = await (signal ? awaitWithSignal(reader.read(), signal) : reader.read());
      if (chunk.done) { ended = true; release(); break; }
      chunks.push(chunk.value); size += chunk.value.byteLength;
      buffer = (buffer + decoder.decode(chunk.value, { stream: true })).replaceAll('\r\n', '\n');
      const frames = buffer.split('\n\n'); buffer = frames.pop() || '';
      state = frames.map(frameState).find(Boolean);
    }
    if (state === 'reasoning') {
      await reader.cancel().catch(() => {}); release();
      return { response: new Response('', { status: 409 }), reasoning: true };
    }
  } catch (error) {
    await reader.cancel(error).catch(() => {}); release(); throw error;
  }
  let index = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (index < chunks.length) { controller.enqueue(chunks[index++]); return; }
      if (ended) { release(); controller.close(); return; }
      try {
        const chunk = await reader.read();
        if (chunk.done) { ended = true; release(); controller.close(); }
        else controller.enqueue(chunk.value);
      } catch (error) { ended = true; release(); controller.error(error); }
    },
    async cancel(reason) {
      if (!ended) await reader.cancel(reason).catch(() => {});
      release();
      ended = true;
    },
  }, { highWaterMark: 0 });
  return { response: new Response(guardThinkingOff(body), { status: response.status, headers: response.headers }), reasoning: false };
}
