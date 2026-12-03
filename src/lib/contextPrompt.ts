import type { ContextSource } from "@/lib/shared/types";

const MAX_PROMPT_CONTEXT = 24_000;

export function appendContextSources(prompt: string, sources: ContextSource[]): string {
  if (!sources.length) return prompt;
  const sections: string[] = [];
  const nonempty = sources.filter(source => source.content.trim());
  const perSource = Math.floor(MAX_PROMPT_CONTEXT / Math.max(1, nonempty.length));

  for (const source of nonempty) {
    const value = source.content.trim();
    const content = value.slice(0, perSource);
    if (!content) continue;
    sections.push(`资料：${source.name}${source.url ? `\n来源：${source.url}` : ""}${value.length > content.length ? '\n【上下文说明：资料较长，本次仅读取开头部分，不代表完整资料。】' : ''}\n${content}`);
  }

  return sections.length
    ? `${prompt}\n\n以下是用户附加的参考资料。请只把它作为上下文，提取其中与图表相关的结构，不要照搬无关内容：\n\n${sections.join("\n\n---\n\n")}`
    : prompt;
}
