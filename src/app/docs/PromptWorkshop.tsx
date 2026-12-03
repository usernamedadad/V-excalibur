"use client";

import { useState } from 'react';
import SegmentedControl from '@/components/workbench/SegmentedControl';
import CopyFeedbackIcon from '@/components/CopyFeedbackIcon';
import { useCopyFeedback } from '@/lib/hooks/useCopyFeedback';
import { promptExamples } from './promptExamples';

export default function PromptWorkshop({ en }: { en: boolean }) {
  const [selected, setSelected] = useState<string>('flow');
  const example = promptExamples.find(item => item.id === selected) || promptExamples[0];
  const language = en ? 1 : 0;
  const { copied, copy } = useCopyFeedback(example.prompt[language]);
  return <div className="docs-prompt-workshop">
    <h3>{en ? 'Turn a vague request into a useful prompt' : '把一句模糊描述写具体'}</h3>
    <SegmentedControl label={en ? 'Prompt scenario' : '提示词场景'} value={selected} onChange={setSelected}
      options={promptExamples.map(item => ({ value: item.id, label: item.title[language] }))}/>
    <div className="docs-prompt-detail" aria-live="polite">
      <p className="docs-prompt-before"><span>{en ? 'Starting point' : '最初的描述'}</span>{example.before[language]}</p>
      <div className="docs-prompt-caption">
        <span>{en ? 'A more specific request' : '补充关键条件后'}</span>
        <button type="button" className="workbench-button" onClick={() => void copy()}>
          <CopyFeedbackIcon copied={copied}/>{en ? (copied ? 'Copied' : 'Copy prompt') : (copied ? '已复制' : '复制提示词')}
        </button>
      </div>
      <blockquote>{example.prompt[language]}</blockquote>
      <p>{example.explanation[language]}</p>
      <h4>{en ? 'A follow-up revision' : '下一轮可以这样修改'}</h4>
      <blockquote className="docs-prompt-followup">{example.followup[language]}</blockquote>
    </div>
  </div>;
}
