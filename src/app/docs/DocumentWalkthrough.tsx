"use client";

import { useState } from 'react';
import Image from 'next/image';
import { Download } from 'lucide-react';

const samples = [
  { image: '/docs/document-upload.png', width: 924, height: 256, title: ['选择用途', 'Choose a purpose'],
    caption: ['添加 Markdown 后选择「原文手绘排版」，然后发送。', 'Attach Markdown, choose Hand-drawn document, and send.'] },
  { image: '/docs/document-canvas.png', width: 720, height: 325, title: ['编辑画布', 'Edit the canvas'],
    caption: ['排版结果是一个新的 Excalidraw 项目。可以移动分区、改文字，也可以继续加批注。', 'The layout opens in a new Excalidraw project. Move a section, edit the text, or add your own annotations.'] },
  { image: '/docs/document-source.png', width: 768, height: 530, title: ['查看原文', 'View the source'],
    caption: ['在画布下方点「原文」，查看导入内容。修改画布后，仍可从这里复制或下载原文。', 'Open Source below the canvas to see the imported content. It remains available to copy or download after you edit the drawing.'] },
];

export default function DocumentWalkthrough({ en }: { en: boolean }) {
  const [step, setStep] = useState(0);
  const language = en ? 1 : 0;
  const current = samples[step];
  return <div className="docs-walkthrough" id="examples">
    <div className="docs-walkthrough-heading">
      <h3>{en ? 'Walkthrough · Lay out a document' : '操作演示 · 排版一篇文档'}</h3>
      <a href="/readme/document-notes.md" download className="workbench-button is-outline"><Download size={14} aria-hidden="true"/>
        {en ? 'Sample Markdown' : '下载演示原文'}</a>
    </div>
    <div className="docs-steps" role="group" aria-label={en ? 'Walkthrough steps' : '演示步骤'}>
      {samples.map((sample, index) => <button className="workbench-button" type="button" aria-pressed={step === index}
        key={sample.image} onClick={() => setStep(index)}>
        {sample.title[language]}
      </button>)}
    </div>
    <figure className="docs-walkthrough-frame">
      <a className="docs-walkthrough-visual" href={current.image} target="_blank" rel="noopener"
        aria-label={en ? `Open full-size screenshot: ${current.title[language]}` : `查看原图：${current.title[language]}`}>
        <Image src={current.image} alt={current.title[language]} width={current.width} height={current.height} unoptimized/>
      </a>
      <figcaption aria-live="polite">{current.caption[language]}</figcaption>
    </figure>
  </div>;
}
