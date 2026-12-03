import {expect,it} from 'vitest';
import {pictorialTextIssues} from './nativePictorialText';
it('finds newly generated pictorial shortcuts in labels and free text',()=>{
 const elements=[{id:'heading',label:{text:'🏕️ 营地选择'}},{id:'list',text:'✅ 带水\n⭐ 检查天气'},{id:'gear',text:'⚙ 推理起点'},{id:'keycap',text:'1️⃣ 准备'}];
 const before=structuredClone(elements);
 expect(pictorialTextIssues(elements,[],'画露营指南').map(i=>i.id)).toEqual(['heading','list','gear','keycap']);
 expect(elements).toEqual(before);
});
it('preserves numbers, punctuation, mathematical notation, arrows and legal marks',()=>{
 expect(pictorialTextIssues([{id:'text',text:'1. A → B ↔ C；© 2026 ® ™；x² + y² = r²，∑ x，√2，∞'}],[],'画知识图')).toEqual([]);
});
it('does not remove user-owned emoji during text or geometry edits, or verbatim source retention',()=>{
 const base=[{id:'owned',text:'✅ 用户自己的任务'},{id:'label',label:{text:'📋 原标题'}}];
 expect(pictorialTextIssues([{...base[0],x:200},{id:'label',label:{text:'📋 修改后的标题'}}],base,'调整文字和位置')).toEqual([]);
 expect(pictorialTextIssues([{id:'quote',text:'🙂 原文'}],[],'逐字保留原文：🙂 原文')).toEqual([]);
 expect(pictorialTextIssues([{id:'new',text:'⭐ 新增装饰'}],base,'调整文字和位置')).toHaveLength(1);
 expect(pictorialTextIssues([{id:'quote',text:'🙂⭐ 原文'}],[],'逐字保留原文：🙂 原文')[0].glyphs).toEqual(['⭐']);
});

it('preserves user-owned glyphs in actual persisted bound labels without exempting unrelated new cards',()=>{
 const base=[{id:'card',type:'rectangle',boundElements:[{id:'label',type:'text'}]},
   {id:'label',type:'text',containerId:'card',text:'✅ 已审批'}];
 expect(pictorialTextIssues([{id:'card',type:'rectangle',x:200,label:{text:'✅ 已审批'}}],base,'移动卡片')).toEqual([]);
 expect(pictorialTextIssues([{id:'other',label:{text:'✅ 新卡片'}}],base,'移动卡片')).toHaveLength(1);
});
