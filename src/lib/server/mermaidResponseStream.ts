import type { z } from 'zod';
import { callLLMStream } from './aiService';
import type { LLMRuntimeConfig } from './requestModelConfig';
import { mermaidMessages, mermaidResult, type mermaidRequestSchema } from './mermaidRequest';
import type { MermaidStreamEvent } from '@/lib/mermaidStream';
import { readSse } from '@/lib/excalidraw/native/sse';
import { recordExperienceUsage } from './experience/modelPolicy';
import { outputTokenBudget } from './outputTokenBudget';
import { ThinkingCompatibilityError } from './thinkingCompatibility';
import { nativeGenerationTimeoutMs } from '@/lib/shared/reasoning';

/** Relay only reasoning explicitly returned by the provider, never request an extra reasoning call. */
export function createMermaidResponseStream(input: z.input<typeof mermaidRequestSchema>, config: LLMRuntimeConfig, signal: AbortSignal) {
  const request = new AbortController(), encoder = new TextEncoder();
  let closed = false;
  let pulse:ReturnType<typeof setInterval>|undefined;
  const abort = () => request.abort();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      pulse=setInterval(()=>{if(!closed&&!request.signal.aborted)controller.enqueue(encoder.encode(': waiting\n\n'));},15000);
      const send = (event: MermaidStreamEvent) => {
        if (!closed && !request.signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      try {
        send({ type: 'started' });
        const upstream = await callLLMStream(mermaidMessages(input.prompt, input.direction || 'auto', input), config,
          { signal: request.signal, maxTokens: outputTokenBudget({ modelId: config.modelId, ceiling: config.maxTokens,
            inputChars: input.prompt.length + (input.currentCode?.length ?? 0) }),
            reasoningEffort: input.reasoningEffort ?? 'default', temperature: .7, useProviderOutputLimit: true,
            timeoutMs: nativeGenerationTimeoutMs(input.reasoningEffort ?? 'default'), includeUsage: true });
        if (request.signal.aborted) { await upstream.cancel().catch(() => {});return; }
        let content = '', thinking = false, finished = false, reasoningChars = 0, sawFinish=false;
        for await (const data of readSse(upstream, request.signal)) {
          if (data === '[DONE]') { if(!sawFinish)finished=true;break; }
          const value = JSON.parse(data), choice = value.choices?.[0];
          await recordExperienceUsage(value.usage);
          if (value.error) throw new Error('生成服务返回错误，原图未更改');
          if (['length', 'max_tokens', 'content_filter'].includes(choice?.finish_reason)) throw new Error('模型输出被截断，原图未更改');
          if (!thinking && choice?.delta?.reasoning_content) { thinking = true;send({ type: 'thinking' }); }
          const reasoning = choice?.delta?.reasoning_content;
          if (typeof reasoning === 'string' && reasoningChars < 60_000) {
            const text = reasoning.slice(0, 60_000 - reasoningChars);
            reasoningChars += text.length;send({ type: 'reasoning-delta', text });
          }
          const text = choice?.delta?.content;
          if (typeof text === 'string' && text) {
            if (finished) throw new Error('生成响应顺序无效，原图未更改');
            content += text;
            if (content.length > 120_000) throw new Error('生成内容过大，原图未更改');
            send({ type: 'delta', text });
          }
          if(typeof choice?.finish_reason==='string'&&choice.finish_reason){sawFinish=true;finished=['stop','end_turn'].includes(choice.finish_reason);}
        }
        if (!finished) throw new Error('生成连接提前结束，原图未更改');
        send({ type: 'complete', data: mermaidResult(content, input.prompt, input) });
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        const safe = ['模型输出被截断，原图未更改', '生成内容过大，原图未更改', '生成连接提前结束，原图未更改',
          '生成响应顺序无效，原图未更改', 'AI 未能生成有效的 Mermaid 代码'].includes(message)
          || error instanceof ThinkingCompatibilityError ? message : '生成服务连接失败，原图未更改';
        send({ type: 'error', message: safe });request.abort();
      } finally {
        clearInterval(pulse);
        signal.removeEventListener('abort', abort);
        if (!closed) { closed = true;controller.close(); }
      }
    },
    cancel() { closed = true;clearInterval(pulse);request.abort();signal.removeEventListener('abort', abort); },
  });
}
