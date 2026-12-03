/** Be conservative for custom model IDs: unknown is not a claim of image support. */
export function isKnownTextOnlyModel(modelId: string): boolean {
  return /^(deepseek-(?:chat|reasoner)|qwen(?:2\.5|3)?-(?:coder|embedding|reranker)(?:[-\w.]*)|gpt-3\.5-turbo(?:[-\w.]*))$/i.test(modelId.trim());
}

/** Classify an explicit provider capability rejection, not authentication/rate/network errors. */
export function isImageCapabilityRejection(status: number | undefined, message = ""): boolean {
  if (status !== 400 && status !== 422) return false;
  if (/(?:invalid|unsupported).{0,20}(?:image format|image size|image data|mime)|(?:图片|图像)(?:格式|大小|尺寸)/i.test(message)) return false;
  return /(?:does not|doesn't|not|unsupported|不支持).{0,65}(?:image|vision|multimodal|图片|视觉)|(?:image|vision|multimodal|image_url|图片|视觉).{0,65}(?:not supported|unsupported|not allowed|only.*text|不支持)/i.test(message);
}

export const IMAGE_MODEL_REQUIRED = "当前配置的模型不支持图片输入，请在模型配置中换用视觉模型后重试。附件已保留，也可以用画布图片工具直接插入原图。 / Use an image-capable model to redraw this attachment, or insert the image using the canvas image tool.";
