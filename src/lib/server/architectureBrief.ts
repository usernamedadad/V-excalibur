import { needsSubjectPlanning } from '../excalidraw/library/subjectPlanning';

import { architectureHint } from '../excalidraw/native/drawingGuidance';
export { architectureHint };

// Use the open diagram contract for technical overviews. Explicit drawing
// instructions and mixed notations still need the full primitive reference.
export function architectureBrief(prompt:string) {
  if (!needsSubjectPlanning(prompt) ||
    /自行绘制|不使用.{0,6}(?:图库|素材)|电路|组织结构|建筑设计|平面图|机房布线|时序|泳道|流程图|思维导图|动画|手绘|颜色|坐标|样式|原样|临摹|示意插画|图标库|\b(?:C4|UML|wireframe|floor plan|circuit|sequence|swimlane|flowchart|animation|exact|style|colors?|coordinates|sketch|logo)\b/i.test(prompt)) return;
  return architectureHint;
}
