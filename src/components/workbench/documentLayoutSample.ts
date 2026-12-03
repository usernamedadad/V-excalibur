import type { HomeAttachment } from '@/lib/homeDraft';

const validationExample = [
  'const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;',
  '',
  'function validateUpload(file: File) {',
  '  if (file.size === 0) return "empty_file";',
  '  if (file.size > MAX_UPLOAD_BYTES) return "too_large";',
  '  return null;',
  '}',
].join('\n');

const sample = {
  'zh-CN': {
    name: '从草稿到交付.md',
    text: `# 从草稿到交付

一张好图能让接手的人快速看懂现状，知道下一步该做什么。下面用一个「上传组件」的小改动，整理一次设计交付。

## 先确认三种状态

| 状态 | 页面显示 | 用户可以做什么 |
| --- | --- | --- |
| 等待文件 | 拖放区与选择按钮 | 拖入文件或浏览本地文件 |
| 上传中 | 文件名与进度 | 查看进度或取消 |
| 上传失败 | 原因与重试按钮 | 保留原文件并重试 |

## 上传前校验

上传前先检查文件。页面根据返回的错误码显示提示。

\`\`\`typescript
${validationExample}
\`\`\`

空文件提示「请选择非空文件」，超限提示「文件超过 4 MB」。网络失败则保留文件，允许原地重试。

## 交付前核对

- 三个状态都使用同一位置显示文件名。
- 失败时说清原因，例如「文件超过 4 MB」。
- 用键盘走一遍选择文件、取消和重试。

> 把设计决定写在图旁边，交接时就少猜一步。
`,
  },
  en: {
    name: 'From draft to delivery.md',
    text: `# From draft to delivery

A good drawing helps the next person see what has been decided and what they need to do. Here is a small upload component ready for handoff.

## Agree on three states

| State | What appears | What the user can do |
| --- | --- | --- |
| Waiting for a file | Drop area and file picker | Drop a file or browse |
| Uploading | File name and progress | Check progress or cancel |
| Upload failed | Reason and retry button | Retry with the same file |

## Validate before uploading

Check the file in the browser before starting the upload. The UI maps each error code below to a specific message.

\`\`\`typescript
${validationExample}
\`\`\`

Ask for a non-empty file when the file is empty. Say “The file exceeds 4 MB” when it is too large. Keep the file available for retry after a network error.

## Before handing it over

- Keep the file name in the same place in every state.
- Explain failures plainly, such as “The file exceeds 4 MB.”
- Use the keyboard to choose a file, cancel, and retry.

> Put design decisions next to the drawing so the next person can find them.
`,
  },
};

export function createDocumentLayoutSample(locale: keyof typeof sample): HomeAttachment {
  const { name, text } = sample[locale];
  return {
    id: crypto.randomUUID(),
    name,
    file: new File([text], name, { type: 'text/markdown' }),
    documentPurpose: 'layout',
  };
}
