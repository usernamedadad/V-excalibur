import { expect, it, vi } from 'vitest';
import { inspectThinkingOff } from './thinkingResponse';

it('preserves original bytes and role frames when SSE separators and Unicode span chunks', async () => {
  const text = 'data: {"choices":[{"delta":{"role":"assistant"}}]}\r\n\r\n'
    + 'data: {"choices":[{"delta":{"content":"你好"}}]}\r\n\r\ndata: [DONE]\r\n\r\n';
  const bytes = new TextEncoder().encode(text);
  const response = new Response(new ReadableStream({ start(controller) {
    for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
    controller.close();
  } }));
  const inspected = await inspectThinkingOff(response, true);
  expect(inspected.reasoning).toBe(false);
  expect(await inspected.response.text()).toBe(text);
});
it('recognizes Anthropic thinking before any text and cancels the rejected body', async () => {
  const cancel = vi.fn();
  const response = new Response(new ReadableStream({ start(controller) {
    controller.enqueue(new TextEncoder().encode('event: content_block_delta\ndata: {"delta":{"type":"thinking_delta","thinking":"private"}}\n\n'));
  }, cancel }));
  expect((await inspectThinkingOff(response, true)).reasoning).toBe(true);
  expect(cancel).toHaveBeenCalledTimes(1);
});
it('cancels a stalled pre-output response when the caller aborts', async () => {
  const cancel = vi.fn(), controller = new AbortController();
  const pending = inspectThinkingOff(new Response(new ReadableStream({ cancel })), true, controller.signal);
  controller.abort(new DOMException('Cancelled', 'AbortError'));
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(cancel).toHaveBeenCalledTimes(1);
});
it('releases an already-ended empty response without double releasing or hanging', async () => {
  const inspected = await inspectThinkingOff(new Response(''), true);
  expect(inspected.reasoning).toBe(false);
  expect(await inspected.response.text()).toBe('');
});
it.each([
  { choices: [{ delta: { reasoning: 'LATE_PRIVATE_THOUGHT' } }] },
  { choices: [{ delta: { reasoning_details: [{ type: 'reasoning.encrypted', data: 'PRIVATE' }] } }] },
  { usage: { completion_tokens_details: { reasoning_tokens: 10 } } },
  { type: 'content_block_start', content_block: { type: 'redacted_thinking', data: 'PRIVATE' } },
])('rejects late reasoning after normal text without exposing it or reading another response', async late => {
  const encoder = new TextEncoder(), cancel = vi.fn();
  let sendLate!: () => void;
  const inspected = await inspectThinkingOff(new Response(new ReadableStream({ start(controller) {
    controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"visible"}}]}\n\n'));
    sendLate = () => controller.enqueue(encoder.encode('data: ' + JSON.stringify(late) + '\n\n'));
  }, cancel })), true);
  const reader = inspected.response.body!.getReader();
  expect(new TextDecoder().decode((await reader.read()).value)).toContain('visible');
  sendLate();
  await expect(reader.read()).rejects.toThrow('未能确认关闭思考');
  await vi.waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
});
it('rejects content followed by reasoning in the same chunk and incomplete final reasoning frames', async () => {
  const content = 'data: {"choices":[{"delta":{"content":"visible"}}]}\n\n';
  for (const end of ['\n\n', '']) {
    const input = new Response(content + 'data: {"choices":[{"delta":{"reasoning_content":"PRIVATE"}}]}' + end);
    const inspected = await inspectThinkingOff(input, true);
    await expect(inspected.response.text()).rejects.toThrow('未能确认关闭思考');
  }
});
it('detects non-streaming redacted thinking and positive reasoning usage', async () => {
  for (const value of [{ content: [{ type: 'redacted_thinking', data: 'PRIVATE' }] },
    { usage: { output_tokens_details: { reasoning_tokens: 12 } } }]) {
    expect((await inspectThinkingOff(Response.json(value), false)).reasoning).toBe(true);
  }
});
