import { describe, expect, it } from 'vitest';
import { resolveAttachmentTask } from './task';
const image = (purpose?:'diagram'|'vector_trace'|'visual_redraw') => ({id:'image',name:'ref.png',file:new File(['image'],'ref.png',{type:'image/png'}),purpose});
describe('automatic attachment intent',()=>{
  it.each(['mermaid','excalidraw'] as const)('routes an image automatically in %s without a purpose selector', mode => {
    expect(resolveAttachmentTask([image()],'处理这张图片',mode)).toMatchObject({kind:'auto_image',mode,prompt:'处理这张图片'});
  });
  it('does not block named character sketches before consulting the model',()=>{
    expect(resolveAttachmentTask([],'画加里奥神盾机甲皮肤','excalidraw')).toMatchObject({kind:'diagram',prompt:'画加里奥神盾机甲皮肤'});
  });
  it('reclassifies old drafts instead of forcing their retired purpose',()=>{
    expect(resolveAttachmentTask([image('visual_redraw')],'','excalidraw').kind).toBe('auto_image');
  });
  it('preserves mixed document references and blank canvas creation',()=>{
    const items=[image(),{id:'doc',name:'doc.md'}];
    expect(resolveAttachmentTask(items,'依据资料整理','mermaid')).toMatchObject({kind:'auto_image',items:[items[0]],references:[items[1]],prompt:'依据资料整理'});
    expect(resolveAttachmentTask([],'','mermaid')).toMatchObject({kind:'diagram',prompt:''});
  });
});
