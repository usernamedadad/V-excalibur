import { expect, it } from 'vitest';
import { generationResponseError } from './generationResponseError';

it('preserves a concrete server explanation', async () => {
  const error = await generationResponseError(Response.json({ message: '请先完成模型配置' }, { status: 422 }));
  expect(error.message).toBe('请先完成模型配置');
});
it.each([[401, '鉴权失败'], [413, '内容过大'], [429, '服务限额'], [504, '响应超时']])(
  'explains HTTP %s without calling every failure overload', async (status, reason) => {
    expect((await generationResponseError(new Response('', { status: Number(status) }))).message).toContain(reason);
  },
);
it('explains missing output and malformed error bodies', async () => {
  expect((await generationResponseError(new Response(null))).message).toContain('没有返回');
  expect((await generationResponseError(new Response('<html>error</html>', { status: 500 }))).message).toContain('HTTP 500');
});
