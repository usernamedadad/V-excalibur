import { recognizeImage } from "@/lib/server/aiService";
import { checkRateLimit, getRequestIp } from "@/lib/server/rateLimit";
import { requestErrorResponse } from "@/lib/server/request";
import { resolveLlmConfig, assertLocalRequest } from "@/lib/server/requestModelConfig";
import { IMAGE_MODEL_REQUIRED, isImageCapabilityRejection, isKnownTextOnlyModel } from "@/lib/modelImageCapability";

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9一-鿿_.-]/g, "_");
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const rate = checkRateLimit(`ai:image:${getRequestIp(request)}`, 15, 60 * 60 * 1000);
    if (!rate.allowed) {
      return Response.json({ success: false, message: "图片识别请求过于频繁，请稍后重试" }, { status: 429 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) return Response.json({ success: false, message: "未上传文件" }, { status: 400 });
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      return Response.json({ success: false, message: "仅支持 JPG、PNG、GIF、WebP 图片" }, { status: 400 });
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return Response.json({ success: false, message: "图片不能超过 10MB" }, { status: 413 });
    }

    const config = resolveLlmConfig(request);
    if (isKnownTextOnlyModel(config.modelId)) {
      return Response.json({ success: false, code: "IMAGE_MODEL_REQUIRED", message: IMAGE_MODEL_REQUIRED }, { status: 422 });
    }
    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    const result = await recognizeImage(
      base64,
      file.type,
      config,
      request.signal,
    );

    if (result.success) {
      return Response.json({
        success: true,
        data: { ...(result.data as object), filename: sanitizeFilename(file.name) },
        message: "识别成功",
      });
    }
    if (isImageCapabilityRejection(result.status, result.message)) {
      return Response.json({ success: false, code: "IMAGE_MODEL_REQUIRED", message: IMAGE_MODEL_REQUIRED }, { status: 422 });
    }
    return Response.json({ success: false, message: result.message || "识别失败" }, { status: 502 });
  } catch (error) {
    return requestErrorResponse(error) ||
      Response.json({ success: false, message: "图片识别服务错误" }, { status: 500 });
  }
}
