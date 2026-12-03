import type { Locale } from '@/components/LanguageProvider';
import type { HomeAttachment } from '@/lib/homeDraft';
import { createDocumentLayoutSample } from './documentLayoutSample';
import { drawingTemplates, type DrawingTemplate } from './templates';

type Sample = 'document' | 'image';
export type ComposerExample = Pick<DrawingTemplate, 'id' | 'title' | 'prompt' | 'preview' | 'mode' | 'animation'>
  & { sample?: Sample };

const imagePreview = '/templates/cases/image-to-diagram.png';

export const featuredExamples: ComposerExample[] = [
  { ...drawingTemplates.find(item => item.id === 'upload-widget')!,
    title: ['文字生成图表', 'Draw from text'] },
  { ...drawingTemplates.find(item => item.id === 'kubernetes-shop')!,
    title: ['使用素材库', 'Draw with library assets'], animation: undefined,
    prompt: ['使用素材库中的 Kubernetes 图标，画一个网店部署架构图：用户经 Ingress 访问 Web 和 API 服务，API 连接 Redis；补充 Pod、持久卷、ConfigMap、Secret 和自动扩缩容，用箭头标明访问关系。', 'Use Kubernetes icons from the asset library to draw a web shop deployment: users access Web and API services through an Ingress, and the API connects to Redis. Include Pods, persistent volumes, ConfigMap, Secret, and autoscaling, with arrows showing the access relationships.'] },
  {
    id: 'document-layout', mode: 'excalidraw', sample: 'document',
    title: ['文档手绘排版', 'Handwritten document layout'],
    prompt: ['保留原文，将这份 Markdown 排成可编辑的手绘笔记。', 'Preserve the text and lay out this Markdown document as editable handwritten notes.'],
    preview: '/templates/cases/document-layout.webp',
  },
  { ...drawingTemplates.find(item => item.id === 'ddos-objects')!,
    title: ['图表动画', 'Animated diagrams'] },
];

export async function loadExampleAttachment(sample: Sample, locale: Locale): Promise<HomeAttachment> {
  if (sample === 'document') return createDocumentLayoutSample(locale);
  const response = await fetch(imagePreview, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('Could not load the sample image');
  const image = await response.blob();
  if (image.type !== 'image/png' || !image.size) throw new Error('The sample image is invalid');
  const name = locale === 'en' ? 'E-commerce microservices.png' : '电商微服务架构图.png';
  return { id: crypto.randomUUID(), name, file: new File([image], name, { type: image.type }) };
}
