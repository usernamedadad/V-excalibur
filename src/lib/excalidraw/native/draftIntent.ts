/**
 * Recognize a request to start a separate document, not the subject to draw.
 * This boundary only acts on explicit, affirmative drawing commands. For
 * an ordinary follow-up keep the live scene/selection and let the existing
 * semantic edit/replace contract decide. Never match text quoted in a label.
 */
export function requestsIndependentDraft(input: string): boolean {
  const s = input.normalize('NFKC').trim().replace(/^(?:(?:然后|接下来|接着|请|麻烦|帮我|给我|现在|能不能|能否|(?:你)?可以|我(?:还)?(?:希望|想让|需要|想要|想)(?:你)?)\s*[,，]?\s*)+/u, '')
    .replace(/^(?:(?:and then|then|now|please|could you|can you|would you|I(?: would|['’]d) like you to|I want you to)\s*[,，]?\s+)+/i, '');
  const clause = s.split(/[。！？!?;\n；]/u, 1)[0].trim();
  // "Draw another node on this diagram" is an edit even with a selection.
  if (/(?:在|加到|加进|放到|放进|添加到)(?:当前|现有|原有|这张|该)(?:的)?(?:画布|图)|\b(?:on|in|inside|into|within|to)\s+(?:this|the current|the existing)\s+(?:diagram|canvas|drawing|chart)\b/i.test(clause)) return false;
  const zh = clause.match(/^(?:(再|另外|另|重新|单独)(?:帮我|给我)?)?(?:绘制|绘|画|制作|创建|生成|新建|来)\s*(?:出)?\s*(另一|另外一|一|个|张|幅|份)?(张|幅|份|个)?\s*(全新的?|新的?|独立的?|单独的?)?\s*(.*)$/u);
  if (zh) {
    const [, prefix, count = '', unit = '', separate, content] = zh;
    if ((!prefix && !separate && !count.includes('另') && !clause.startsWith('新建')) ||
      prefix === '重新' && !separate && !count.includes('另')) return false;
    // Count classifier 张/幅 is typical of a whole drawing, but also of a card.
    if (/^(?:小|新的?|另外的?|独立的?)*(?:卡片|节点|结点|图标|图例|边框|箭头|连线|标签|文字框|方框|矩形|图层|图元|图案)/u.test(content)) return false;
    return /[张幅]/u.test(count+unit) || /^(?:图稿|图表|图|白板|画布|草图|插画|海报|地图|示意图)/u.test(content)
      || /^[^，,]{0,40}(?:图|插画|海报|白板|图稿)(?:$|[\s，,:：的])/u.test(content);
  }
  if (/^(?:新图(?:稿)?|新的一张图|另一张图|new (?:diagram|drawing|chart))\s*[:：,，]/iu.test(clause)) return true;
  const en = clause.match(/^(?:draw|create|make|generate|start|sketch|design)\s+(?:(?:me|us)\s+)?(?:(?:a|an|one|the)\s+)?(new|fresh|another|different|separate|independent|completely new|brand[- ]new)\s*,?\s+(.+)/i);
  if (!en) return false;
  const noun = en[2].split(/[,:\s]?\s+(?:of|for|about|showing|illustrating|that|with|depicting)\b|[,:]/i,1)[0].trim();
  if (/\b(?:node|card|edge|arrow|label|box|icon|element|section|lane|frame)s?\b/i.test(noun)) return false;
  return /^(?:[\w-]+\s+){0,8}(?:diagram|drawing|chart|flowchart|map|sketch|illustration|poster|whiteboard|infographic|canvas|wireframe)\b/i.test(noun)
    || /^(?:from scratch|standalone)\b/i.test(noun);
}
