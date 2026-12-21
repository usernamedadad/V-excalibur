import { materialScopeText } from './materialScopeText';
import {requestedBrowseCategories} from './browseCategories';

/** Architecture needs its subjects before stock retrieval; other drawing forms
 * keep their own composition and notation rather than inheriting these tiers. */
export function needsSubjectPlanning(prompt:string) {
  const request=materialScopeText(prompt);
  if(/组织(?:架构|结构)|organization(?:al)?\s*chart|org\s*chart/i.test(request))return false;
  return /架构|网络拓扑|\b(?:architecture|network\s+topology)\b/i.test(request);
}

/** Expose discovery for architecture and named ecosystems. This makes tools
 * available; it does not require a lookup or require the user to name an asset. */
export function needsLibraryLookup(prompt: string) {
  const request = materialScopeText(prompt);
  return needsSubjectPlanning(request)
    || /信息图|图解|旅程图|故事板|科普|示意图|插画|\b(?:infographic|storyboard|illustrated|journey map|visual guide)\b/i.test(request)
    || requestedBrowseCategories(request).length>0
    || /素材库|素材包|复用.{0,12}(素材|图标)|(?:现成|官方|品牌).{0,8}(素材|图标|标志)|阿里云|华为云|腾讯云/i.test(request)
    || /\b(?:AWS|Azure|GCP|Google Cloud|Kubernetes|VMware|Oracle Cloud|stock (?:assets?|icons?)|(?:asset|icon) librar(?:y|ies)|(?:official|brand) (?:icons?|logos?))\b/i.test(request);
}

/** On a blank canvas, let diagram authors discover symbols without naming a pack. */
export function needsDiagramLibrary(prompt: string) {
  return needsLibraryLookup(prompt) ||
    /流程图|时序图|序列图|用例图|部署图|数据流图|泳道图|思维导图|状态图|拓扑图|组织(?:架构|结构)图|图标|图示|\b(?:icons?|logos?|illustrate|org(?:anizational)? chart|flowchart|mind[ -]?map|(?:sequence|use case|deployment|activity|data flow|state|network) diagram)\b/i.test(materialScopeText(prompt));
}
