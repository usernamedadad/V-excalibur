"use client";

import './AssistantWelcome.css';

interface Props {
  english: boolean;
  hasContent: boolean;
}

export default function AssistantWelcome({ english, hasContent }: Props) {
  return <div className="assistant-welcome">
    <h3>{hasContent ? (english ? 'Continue editing' : '继续编辑') : (english ? 'Start a conversation' : '从这里开始')}</h3>
    <p>{hasContent ? (english ? 'Describe a change, or select part of the drawing.' : '说说需要调整的地方，也可以先选中图形。')
      : (english ? 'Describe a drawing or upload an image.' : '描述要画的内容，或上传一张图片。')}</p>
  </div>;
}
