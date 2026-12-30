import { z } from 'zod';
import { readSse } from './excalidraw/native/sse';

const resultSchema = z.object({ mermaid_code: z.string().min(1).max(120_000), title: z.string().max(120),
  format: z.literal('mermaid'), direction: z.enum(['TD', 'LR', 'BT', 'RL']) });
export const mermaidEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('started') }), z.object({ type: z.literal('thinking') }),
  z.object({ type: z.literal('delta'), text: z.string().max(120_000) }),
  z.object({ type: z.literal('reasoning-delta'), text: z.string().max(60_000) }),
  z.object({ type: z.literal('complete'), data: resultSchema }),
  z.object({ type: z.literal('error'), message: z.string().max(500), status: z.number().int().min(100).max(599).optional() }),
]);
export type MermaidStreamEvent = z.infer<typeof mermaidEventSchema>;
export type MermaidProgress = { phase: 'waiting' | 'thinking' | 'receiving' | 'validating' | 'saving'; code: string; reasoning?: string };

/** Partial text is temporary display data; only a complete terminal result may be validated/committed. */
export async function consumeMermaidStream(response: Response, signal: AbortSignal, progress: (value: MermaidProgress) => void) {
  if (!response.ok || !response.body) throw new Error('API_REQUEST_FAILED');
  if (!response.headers.get('content-type')?.includes('text/event-stream')) throw new Error('生成服务未返回流式结果，原图未更改');
  let started = false, code = '', result: z.infer<typeof resultSchema> | undefined;
  let lastUpdate = 0, lastPhase: MermaidProgress['phase'] = 'waiting';
  let reasoning = '';
  const update = (phase: MermaidProgress['phase'], force = false) => {
    const now = Date.now();
    if (!force && phase === lastPhase && now - lastUpdate < 50) return;
    lastUpdate = now;lastPhase = phase;progress({ phase, code, ...(reasoning ? { reasoning } : {}) });
  };
  for await (const data of readSse(response.body, signal)) {
    const event = mermaidEventSchema.parse(JSON.parse(data));
    if (result) throw new Error('完成后收到多余生成内容，原图未更改');
    if (event.type === 'error') throw new Error(event.message);
    if (event.type === 'started') {
      if (started) throw new Error('重复的生成标识，原图未更改');
      started = true;update('waiting', true);continue;
    }
    if (!started) throw new Error('生成响应顺序无效，原图未更改');
    if (event.type === 'thinking') { if (!code) update('thinking');continue; }
    if (event.type === 'reasoning-delta') { reasoning = (reasoning + event.text).slice(-60_000);update(code ? 'receiving' : 'thinking');continue; }
    if (event.type === 'delta') {
      code += event.text;
      if (code.length > 120_000) throw new Error('生成内容过大，原图未更改');
      update('receiving');continue;
    }
    if (!code.trim()) throw new Error('模型没有输出图表内容，原图未更改');
    result = event.data;code = result.mermaid_code;update('validating', true);
    break; // A validated terminal result does not depend on the socket reaching EOF.
  }
  signal.throwIfAborted();
  if (!result) throw new Error('生成连接提前结束，原图未更改');
  return result;
}
