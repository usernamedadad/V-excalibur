/** Relay SSE while owning the upstream reader and consumer-cancellation signal. */
export function createChatResponseStream(
  open: (signal: AbortSignal) => Promise<ReadableStream<Uint8Array>>,
  signal: AbortSignal,
): ReadableStream<Uint8Array> {
  const request = new AbortController();
  const abort = () => request.abort();
  signal.addEventListener("abort", abort, { once: true });
  if (signal.aborted) abort();
  const encoder = new TextEncoder();
  let cancelled = false;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const upstream = await open(request.signal);
        reader = upstream.getReader();
        if (cancelled) {
          await reader.cancel();
          return;
        }
        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done || cancelled) break;
          controller.enqueue(value);
        }
        if (!cancelled) controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      } catch (error) {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : "AI 服务请求失败";
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: message })}\n\n`));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      } finally {
        signal.removeEventListener("abort", abort);
        reader?.releaseLock();
        if (!cancelled) controller.close();
      }
    },
    async cancel(reason) {
      cancelled = true;
      signal.removeEventListener("abort", abort);
      request.abort();
      await reader?.cancel(reason).catch(() => {});
    },
  });
}
