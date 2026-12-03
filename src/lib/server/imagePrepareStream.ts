import type { ImageProgress } from '@/lib/shared/imageWorkflow';

/** Progress only: the complete scene is committed once, after all preparation succeeds. */
export function imagePrepareStream(request: Request,
  work: (request: Request, progress: (value: ImageProgress) => void, signal: AbortSignal) => Promise<Response>) {
  const cancelled = new AbortController();
  const signal = AbortSignal.any([request.signal, cancelled.signal]);
  const encoder = new TextEncoder();
  let closed = false;
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: unknown) => { if (!closed && !signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); };
      const pulse = setInterval(() => { if (!closed && !signal.aborted) controller.enqueue(encoder.encode(': waiting\n\n')); }, 15000);
      const close = () => { if (!closed) { closed = true; controller.close(); } };
      signal.addEventListener('abort', close, { once: true });
      try {
        signal.throwIfAborted();
        const response = await work(request, value => send({ type: 'progress', ...value }), signal);
        const result = await response.json();
        send(response.ok && result.success ? { type: 'complete', data: result.data }
          : { type: 'error', message: result.message || '图片处理未完成，附件已保留', status: response.status });
      } catch {
        send({ type: 'error', message: '图片处理未完成，附件已保留', status: 502 });
      } finally {
        clearInterval(pulse); signal.removeEventListener('abort', close); close();
      }
    },
    cancel() { closed = true; cancelled.abort(); },
  });
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' } });
}
