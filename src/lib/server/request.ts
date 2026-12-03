import { readBoundedBody } from './boundedBody';

export async function readJsonBody(request: Request, maxBytes = 256_000): Promise<unknown> {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > maxBytes) throw new Error("PAYLOAD_TOO_LARGE");

  const text = new TextDecoder().decode(await readBoundedBody(request.body, maxBytes, request.signal));

  try {
    return JSON.parse(text);
  } catch {
    throw new Error("INVALID_JSON");
  }
}

export function requestErrorResponse(error: unknown) {
  if (error instanceof Error && error.message === "CROSS_ORIGIN_REQUEST") return Response.json({ success: false, message: "不允许跨站请求" }, { status: 403 });
  if (error instanceof Error && error.message === "INVALID_MODEL_CONFIG") return Response.json({ success: false, message: "模型地址无效或不允许访问" }, { status: 422 });
  if (error instanceof Error && error.message === "UNAUTHORIZED") {
    return Response.json({ success: false, message: "请先登录" }, { status: 401 });
  }
  if (error instanceof Error && error.message === "PAYLOAD_TOO_LARGE") {
    return Response.json({ success: false, message: "请求内容过大" }, { status: 413 });
  }
  if (error instanceof Error && error.message === "INVALID_JSON") {
    return Response.json({ success: false, message: "请求格式不正确" }, { status: 400 });
  }
  if (error instanceof Error && error.message === "LLM_CONFIG_REQUIRED") {
    return Response.json({ success: false, message: "请先完成模型配置" }, { status: 422 });
  }
  return null;
}
