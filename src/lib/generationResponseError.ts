/** Preserve our server's actionable explanation rather than treating every HTTP error as overload. */
export async function generationResponseError(response: Response): Promise<Error> {
  const payload: unknown = await response.json().catch(() => null);
  const message = payload && typeof payload === 'object' && 'message' in payload ? payload.message : undefined;
  if (typeof message === 'string' && message.trim()) return new Error(message.trim().slice(0, 500));
  const reasons: Record<number, string> = {
    401: '模型服务鉴权失败，请检查 API Key 或体验资格。',
    403: '生成请求被拒绝，请检查访问权限。',
    413: '请求内容过大，请减少参考资料或画布内容后重试。',
    422: '生成请求未通过校验，请检查模型配置和输入内容。',
    429: '请求达到服务限额，请稍后重试或使用自己的模型。',
    502: '模型服务未返回有效结果，请稍后重试。',
    503: '生成服务暂不可用，请稍后重试。',
    504: '模型服务响应超时，请稍后重试。',
  };
  return new Error(reasons[response.status] || (response.ok
    ? '模型没有返回可读取的图表内容，请重试。'
    : `生成请求失败（HTTP ${response.status}），请重试。`));
}
