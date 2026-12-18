import {needsSubjectPlanning} from '../library/subjectPlanning';

/** Model-proposed corridors on a fresh node-link drawing are geometry, not semantic
 * edges. User-authored routing and existing/manual diagrams remain authoritative. */
export function refineDraftCorridors(prompt:string, linkedAssets = false) {
  if(/(?:左|右|上|下)(?:侧|边)?端口|\b(?:exit|enter)\b[^.\n]{0,40}\b(?:left|right|top|bottom)\b/i.test(prompt))return false;
  const flow=/流程图|审批流程|业务流程|flowchart/i.test(prompt)&&!/时序|sequence\s*diagram|泳道|swimlane/i.test(prompt);
  const graph = linkedAssets && !/时序|泳道|思维导图|sequence\s*diagram|swimlane|mind\s*map/i.test(prompt);
  if(!needsSubjectPlanning(prompt)&&!flow&&!graph)return false;
  return !/(?:箭头|连线|连接线)[^，,。；;\n]{0,18}(?:固定(?:端点|路线|路径|通道)|指定(?:端口|端点|路径|通道|左|右|上|下)|沿着|绕过|绕到|从[^，,。；;\n]{0,8}[侧边])|(?:沿着|绕过|绕到)[^，,。；;\n]{0,18}(?:箭头|连线|连接线)|(?:route|routing|arrow|connector)[^,;.\n]{0,25}(?:via|fixed path|fixed port|corridor|left side|right side|top side|bottom side)/i.test(prompt);
}
