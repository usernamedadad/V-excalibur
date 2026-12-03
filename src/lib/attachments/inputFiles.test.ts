import { expect, it } from 'vitest';
import { appendAttachmentFiles, clipboardImages } from './inputFiles';
it('shares validation and rejects an entire over-limit batch without losing existing attachments',()=>{
 const file=new File(['x'],'image.png',{type:'image/png'}),items=Array.from({length:6},(_,i)=>({id:String(i),name:String(i),file}));
 expect(()=>appendAttachmentFiles(items,[file],false)).toThrow('6');expect(items).toHaveLength(6);
 expect(appendAttachmentFiles([], [file],false)[0]).toMatchObject({name:'image.png',file});
});
it('ignores text clipboard data and accepts image files once',()=>{
 const file=new File(['x'],'image.png',{type:'image/png'});
 const data={items:[{kind:'string',type:'text/plain',getAsFile:()=>null},{kind:'file',type:'image/png',getAsFile:()=>file}]} as unknown as DataTransfer;
 expect(clipboardImages(data)).toEqual([file]);expect(clipboardImages({items:[]} as unknown as DataTransfer)).toEqual([]);
});
