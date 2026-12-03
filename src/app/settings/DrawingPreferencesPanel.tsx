"use client";

import { useId, useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ChoiceSelect } from '@/components/ui/choice-select';
import { SCENE_STYLES, parseSceneStyle } from '@/lib/excalidraw/style/profiles';
import { CORNER_OPTIONS, parseRectCorners } from '@/lib/excalidraw/style/corners';
import { DRAWING_INSTRUCTION_LIMIT, readDrawingPreferences, saveDrawingPreferences } from '@/lib/drawingPreferences';
import SegmentedControl from '@/components/workbench/SegmentedControl';

export default function DrawingPreferencesPanel({ en }: { en: boolean }) {
  const [draft, setDraft] = useState(readDrawingPreferences);
  const formId = useId();
  const appearanceId = useId();
  const instructionsId = useId();
  const instructionsHintId = useId();
  const styles = en ? ['Original', 'Bold comic', 'Pop sketch', 'Clean lines', 'Modern cards'] : ['默认手绘', '浓彩漫画', '波普手绘', '简洁制图', '现代卡片'];
  const corners = en ? ['Auto', 'Rounded', 'Square'] : ['自动', '圆角', '直角'];
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      saveDrawingPreferences(draft);
      toast.success(en ? 'Drawing preferences saved.' : '已保存绘图偏好。');
    }
    catch { toast.error(en ? 'Could not save drawing preferences.' : '无法保存绘图偏好。'); }
  };
  return <>
    <header className="model-settings-panel-header">
      <h2>{en ? 'Drawing preferences' : '绘图偏好'}</h2>
    </header>
    <div className="model-settings-body">
      <form id={formId} className="drawing-preferences-form" onSubmit={save}>
        <div role="group" aria-labelledby={appearanceId}>
          <h3 id={appearanceId}>{en ? 'Appearance of new Excalidraw drawings' : '新建 Excalidraw 图稿的外观'}</h3>
          <div className="drawing-preferences-row">
            <span>{en ? 'Default style' : '默认风格'}</span>
            <ChoiceSelect label={en ? 'Default style' : '默认风格'} value={draft.style} placeholder={styles[0]}
              options={SCENE_STYLES.map((value, index) => ({ value, label: styles[index] }))}
              onChange={value => setDraft(current => ({ ...current, style: parseSceneStyle(value) }))}/>
          </div>
          <div className="drawing-preferences-row">
            <span>{en ? 'Rectangle corners' : '矩形边角'}</span>
            <SegmentedControl label={en ? 'Rectangle corners' : '矩形边角'} value={draft.corners}
              options={CORNER_OPTIONS.map((value, index) => ({ value, label: corners[index] }))}
              onChange={value => setDraft(current => ({ ...current, corners: parseRectCorners(value) }))}/>
          </div>
        </div>
        <div className="drawing-preferences-row">
          <span>{en ? 'Play connector flow by default' : '默认播放连线流向'}</span>
          <SegmentedControl label={en ? 'Connector flow' : '连线流向'} value={draft.flowAnimation ? 'on' : 'off'}
            options={[{ value: 'off', label: en ? 'Off' : '关闭' }, { value: 'on', label: en ? 'On' : '开启' }]}
            onChange={value => setDraft(current => ({ ...current, flowAnimation: value === 'on' }))}/>
        </div>
        <div className="drawing-preferences-instructions">
          <label htmlFor={instructionsId}>{en ? 'Custom drawing instructions' : '自定义绘图指令'}</label>
          <p id={instructionsHintId}>{en ? 'Used when generating diagrams with Excalidraw or Mermaid.' : '适用于 Excalidraw 和 Mermaid 的 AI 绘图。'}</p>
          <textarea id={instructionsId} aria-describedby={instructionsHintId} rows={4}
            maxLength={DRAWING_INSTRUCTION_LIMIT} value={draft.instructions}
            onChange={event => setDraft(current => ({ ...current, instructions: event.target.value }))}
            placeholder={en ? 'e.g. Group services by domain and use dashed arrows for calls between groups' : '例如：服务按业务域分组，跨组调用用虚线箭头'}/>
        </div>
      </form>
    </div>
    <footer className="model-settings-footer">
      <div className="model-settings-actions">
        <Button type="submit" form={formId} className="model-save-button">
          <Save className="size-4" aria-hidden="true"/>{en ? 'Save preferences' : '保存偏好'}
        </Button>
      </div>
    </footer>
  </>;
}
