import { readSse } from '@/lib/excalidraw/native/sse';
import { imageProgressSchema, type ImageProgress } from '@/lib/shared/imageWorkflow';

/** A progress frame is not a result. Lost/incomplete streams never commit a partial scene. */
export async function imageStreamResult<T>(body: ReadableStream<Uint8Array>, signal: AbortSignal,
  progress?: (value: ImageProgress) => void): Promise<T> {
  let completed = false, result: T | undefined;
  for await (const data of readSse(body, signal)) {
    const event = JSON.parse(data);
    if (completed) throw new Error('图片处理返回了重复结果，原画布未更改');
    if (event.type === 'error') throw new Error(typeof event.message === 'string' ? event.message : '图片处理失败，附件已保留');
    if (event.type === 'progress') {
      const value = { ...event }; delete value.type;
      progress?.(imageProgressSchema.parse(value));
    } else if (event.type === 'complete' && event.data) { completed = true; result = event.data; }
  }
  signal.throwIfAborted();
  if (!completed) throw new Error('图片处理连接提前结束，附件已保留');
  return result!;
}
