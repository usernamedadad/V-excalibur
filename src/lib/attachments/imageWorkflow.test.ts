import { expect, it } from 'vitest';
import { imageBatchTimeoutMs, imageProgressText, imageRequestTiming } from '../shared/imageWorkflow';
import { imageStreamResult } from './responseStream';
import { attachmentTaskTimeoutMs } from './taskTimeout';

const signal = () => new AbortController().signal;
const stream = (events: unknown[]) => new ReadableStream<Uint8Array>({ start(c) {
  for (const event of events) c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
  c.close();
} });
it('gives later images their own full budget with queue and final commit headroom', () => {
  expect(imageRequestTiming('on').modelMs).toBeGreaterThan(imageRequestTiming('none').modelMs);
  expect(imageBatchTimeoutMs(2,'none') - imageBatchTimeoutMs(1,'none')).toBeGreaterThan(imageRequestTiming('none').requestMs);
  expect(imageBatchTimeoutMs(1,'on')).toBeGreaterThan(imageRequestTiming('on').requestMs);
  expect(attachmentTaskTimeoutMs({kind:'diagram',items:[],mode:'excalidraw',prompt:''},'on')).toBe(180000);
  expect(imageProgressText({stage:'reviewing',index:2,total:3})).toContain('图片 2 / 3 · 核对图案');
});
it('reports actual phases and returns only one complete result', async () => {
  const phases: unknown[] = [];
  const result = await imageStreamResult(stream([{type:'progress',stage:'generating'}, {type:'progress',stage:'reviewing'},
    {type:'complete',data:{kind:'diagram',mermaid_code:'flowchart LR\nA-->B'}}]),signal(),value=>phases.push(value));
  expect(phases).toEqual([{stage:'generating'},{stage:'reviewing'}]);
  expect(result).toMatchObject({kind:'diagram'});
});
it('rejects truncated, duplicate and error streams rather than using progress as successful content', async () => {
  await expect(imageStreamResult(stream([{type:'progress',stage:'refining'}]),signal())).rejects.toThrow('提前结束');
  await expect(imageStreamResult(stream([{type:'complete',data:{}},{type:'complete',data:{}}]),signal())).rejects.toThrow('重复');
  await expect(imageStreamResult(stream([{type:'error',message:'附件已保留'}]),signal())).rejects.toThrow('附件已保留');
});
it('cancels a waiting body and never returns a late result', async () => {
  const controller = new AbortController(); let cancelled = false;
  const body = new ReadableStream<Uint8Array>({cancel(){cancelled=true;}});
  const promise = imageStreamResult(body,controller.signal);
  const rejected = expect(promise).rejects.toThrow();
  controller.abort(); await rejected;
  expect(cancelled).toBe(true);
});
