/** Excluded drawing styles and materials must not open a catalogue category.
 * This is only a retrieval hint; the original user request is never rewritten. */
export function materialScopeText(prompt: string): string {
  const boundary = '(?=[，,。.;；\\n]|$|但是|但要|但需|而是|改用|换用|保留|\\b(?:but|instead|rather|keep)\\b)';
  const chinese = '(?:(?:不要|请勿|别|避免|禁止)(?:再)?(?:使用|采用|添加|加入|画成|绘制成|画|绘制|做成|变成)|不(?:画|绘制)(?:成)?|(?:不用|无需|不需要)(?!省略|删除|移除|去掉|忽略|漏掉))';
  const english = "\\b(?:without|avoid|do not|don't)\\b(?!\\s+(?:omitting|omit|removing|remove|skip|forget|drop)\\b)";
  return prompt.replace(new RegExp(`(?:${chinese}|${english})[^，,。.;；\\n]*?${boundary}`, 'gi'), ' ');
}
