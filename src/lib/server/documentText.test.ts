import { expect, it } from 'vitest';
import JSZip from 'jszip';
import { extractDocumentText, assertBoundedDocx, boundedReference } from './documentText';
import { extractPageText } from './pageText';
import { appendContextSources } from '../contextPrompt';

it('extracts actual DOCX paragraphs without executing or rendering embedded content',async()=>{
  const zip = new JSZip();
  zip.file('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Source → Parse → Index</w:t></w:r></w:p></w:body></w:document>');
  const bytes = await zip.generateAsync({type:'nodebuffer'});
  expect(await extractDocumentText(bytes,'docx',new AbortController().signal)).toContain('Source → Parse → Index');
  expect(()=>assertBoundedDocx(Buffer.from('not a zip'))).toThrow();
  const bad = Buffer.from(bytes), index=bad.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]));
  bad.writeUInt32LE(100_000_000,index+24);
  expect(()=>assertBoundedDocx(bad)).toThrow('过大');
});
it('extracts a text PDF and rejects a scanned PDF without pretending OCR occurred',async()=>{
  const make = (text:string) => {
    const stream = text ? `BT /F1 12 Tf 20 100 Td (${text}) Tj ET` : '';
    const objects = ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
    let pdf='%PDF-1.4\n';const positions=[0];
    objects.forEach((object,i)=>{positions.push(pdf.length);pdf+=`${i+1} 0 obj\n${object}\nendobj\n`;});
    const xref=pdf.length;
    pdf+=`xref\n0 6\n0000000000 65535 f \n${positions.slice(1).map(p=>String(p).padStart(10,'0')+' 00000 n ').join('\n')}\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return Buffer.from(pdf);
  };
  expect(await extractDocumentText(make('Actual source'),'pdf',new AbortController().signal)).toContain('Actual source');
  await expect(extractDocumentText(make(''),'pdf',new AbortController().signal)).rejects.toThrow('扫描件');
  // PDF.js cold import and worker initialization can exceed 5s in the parallel suite.
}, 15_000);
it('excludes navigation and scripts and distributes a finite prompt budget among all references',()=>{
  const text=extractPageText('<html><body><nav>Noise</nav><main><h1>Structure</h1><p>Real content</p></main><script>bad()</script></body></html>');
  expect(text).toContain('Real content');expect(text).not.toContain('Noise');expect(text).not.toContain('bad()');
  expect(boundedReference('a'.repeat(60_000))).toHaveLength(50_000);
  expect(boundedReference('a'.repeat(60_000))).toContain('读取说明');
  const prompt=appendContextSources('画图',[{id:'1',type:'file',name:'first',content:'a'.repeat(30_000)}, {id:'2',type:'file',name:'second',content:'actual second source'}]);
  expect(prompt).toContain('actual second source');expect(prompt).toContain('不代表完整资料');
});
