// Run with Node 24, or node --experimental-strip-types on Node 22.13+.
import { writeFile } from 'node:fs/promises';
import { chineseGuide } from '../../src/app/docs/content.zh.ts';
import { promptExamples } from '../../src/app/docs/promptExamples.ts';

function markdown(block) {
  switch (block.type) {
    case 'paragraph': return block.text;
    case 'heading': return `## ${block.text}`;
    case 'table': return [
      `| ${block.headings.join(' | ')} |`,
      `| ${block.headings.map(() => '---').join(' | ')} |`,
      ...block.rows.map(row => `| ${row.join(' | ')} |`),
    ].join('\n');
    case 'note': return `### ${block.title}\n\n${block.text}`;
    default: throw new Error(`Unsupported prompt block: ${block.type}`);
  }
}

const examples = promptExamples.map(example => [
  `### ${example.title[0]}`,
  `最初的描述：${example.before[0]}`,
  `\`\`\`text\n${example.prompt[0]}\n\`\`\``,
  example.explanation[0],
  `下一轮修改：\n\n> ${example.followup[0]}`,
].join('\n\n'));

const body = [
  '# 提示词怎么写',
  '<!-- 与站内指南共用内容。更新后运行 node scripts/docs/sync-prompt-guide.mjs。 -->',
  '[使用指南](getting-started.md) · [文档目录](README.md)',
  ...chineseGuide.prompt.map(markdown),
  '## 从模糊描述到具体请求',
  ...examples,
].join('\n\n') + '\n';

await writeFile(new URL('../../docs/prompting.md', import.meta.url), body, 'utf8');
console.log('Updated docs/prompting.md from the shared prompt content.');
