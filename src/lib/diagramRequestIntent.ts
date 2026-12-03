/** Only explicit fresh-diagram language bypasses the current Mermaid source. */
export function wantsNewDiagram(prompt: string): boolean {
  const instruction = prompt.split('\n\n以下是用户附加的参考资料')[0].trim();
  if (/^(?:请|帮我|请帮我)?(?:在|给|为).{0,12}(?:图中|图上|图里|当前图)|(?:添加|新增|增加|补充).{0,12}(?:节点|分支|模块|关系)/.test(instruction)) return false;
  return /(?:重新|另外|再|换一[张个幅]|新建|全新).{0,12}(?:画|生成|绘制|制作)|^(?:请|帮我|请帮我)?(?:画|生成|绘制|制作)(?:一[张个幅]|一个).{1,100}(?:图|架构|流程|关系)|\b(?:new|another|different)\b.{0,30}\b(?:diagram|chart|graph)\b/i.test(instruction);
}
