import {afterEach,expect,it,vi} from 'vitest';
import {NativePreviewQueue} from './previewQueue';

afterEach(()=>vi.useRealTimers());
const deferred=()=>{let resolve!:()=>void;const promise=new Promise<void>(done=>{resolve=done;});return {promise,resolve};};
it('coalesces newer drafts while a conversion is slow without concurrent renders',async()=>{
  vi.useFakeTimers();
  const first=deferred(),seen:number[]=[],queue=new NativePreviewQueue(160,()=>{});
  queue.schedule(async()=>{seen.push(1);await first.promise;});
  await vi.advanceTimersByTimeAsync(0);
  queue.schedule(async()=>{seen.push(2);});queue.schedule(async()=>{seen.push(3);});
  await vi.advanceTimersByTimeAsync(500);expect(seen).toEqual([1]);
  first.resolve();await vi.advanceTimersByTimeAsync(0);
  expect(seen).toEqual([1,3]);queue.dispose();
});
it('prevents an obsolete frame from publishing after correction or cancellation',async()=>{
  vi.useFakeTimers();
  const gate=deferred(),paint=vi.fn(),queue=new NativePreviewQueue(160,()=>{});
  queue.schedule(async current=>{await gate.promise;if(current())paint();});
  await vi.advanceTimersByTimeAsync(0);queue.invalidate();gate.resolve();
  await vi.advanceTimersByTimeAsync(0);expect(paint).not.toHaveBeenCalled();
  queue.schedule(async current=>{if(current())paint();});
  await vi.advanceTimersByTimeAsync(160);expect(paint).toHaveBeenCalledTimes(1);queue.dispose();
});
it('settles before final rendering and ignores errors from obsolete work',async()=>{
  vi.useFakeTimers();
  const gate=deferred(),failure=vi.fn(),queue=new NativePreviewQueue(160,failure);
  queue.schedule(async()=>{await gate.promise;throw Error('old draft');});
  await vi.advanceTimersByTimeAsync(0);queue.invalidate();const settled=queue.settle();gate.resolve();await settled;
  expect(failure).not.toHaveBeenCalled();queue.dispose();
});
it('displays a valid in-flight first frame before completion instead of discarding it',async()=>{
  vi.useFakeTimers();
  const gate=deferred(),paint=vi.fn(),queue=new NativePreviewQueue(160,()=>{});
  queue.schedule(async current=>{await gate.promise;if(current())paint();});
  await vi.advanceTimersByTimeAsync(0);const settled=queue.settle();gate.resolve();await settled;
  expect(paint).toHaveBeenCalledTimes(1);queue.dispose();
});
