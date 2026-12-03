import {catalogItems} from './catalog';
import {materialEcosystem} from './productScope';

// Shared category identity for browsing and AI discovery; does not require stock usage.
export const browseCategories=[
 {id:'all',label:'全部素材',group:''},
 {id:'aws',label:'AWS',group:'云平台'},
 {id:'gcp',label:'Google Cloud',group:'云平台'},
 {id:'azure',label:'Microsoft Azure',group:'云平台'},
 {id:'oci',label:'Oracle Cloud',group:'云平台'},
 {id:'forms',label:'表单控件',group:'界面与原型'},
 {id:'ui',label:'界面线框',group:'界面与原型'},
 {id:'web',label:'网页组件',group:'界面与原型'},
 {id:'electrical',label:'电路',group:'专业图形'},
 {id:'logic',label:'数字逻辑',group:'专业图形'},
 {id:'bpmn',label:'BPMN 流程',group:'专业图形'},
 {id:'dfd',label:'数据流图（DFD）',group:'专业图形'},
 {id:'algorithms',label:'算法与数据结构',group:'专业图形'},
 {id:'uml',label:'UML 与 ER',group:'专业图形'},
 {id:'integration',label:'企业集成模式',group:'专业图形'},
 {id:'industrial',label:'工艺管道与仪表',group:'专业图形'},
 {id:'signal',label:'信号处理',group:'专业图形'},
 {id:'charts',label:'数据可视化',group:'专业图形'},
 {id:'math',label:'数学',group:'科学与教学'},
 {id:'chemistry',label:'化学',group:'科学与教学'},
 {id:'astronomy',label:'天文',group:'科学与教学'},
 {id:'biology',label:'生物与人体',group:'科学与教学'},
 {id:'machine-learning',label:'机器学习',group:'科学与教学'},
 {id:'floor-plan',label:'建筑平面图',group:'生活与空间'},
 {id:'transport',label:'地图与交通',group:'生活与空间'},
 {id:'games',label:'棋盘与卡牌',group:'生活与空间'},
 {id:'music',label:'音乐记谱',group:'生活与空间'},
 {id:'architecture',label:'架构与网络',group:'软件与系统'},
 {id:'kubernetes',label:'Kubernetes',group:'软件与系统'},
 {id:'vmware',label:'VMware',group:'软件与系统'},
 {id:'virtualization',label:'计算与虚拟化',group:'软件与系统'},
 {id:'data',label:'数据与文档',group:'软件与系统'},
 {id:'business-modeling',label:'业务与领域建模',group:'软件与系统'},
 {id:'languages',label:'编程语言',group:'软件与系统',topics:/编程语言|\bprogramming languages?\b/i},
 {id:'development',label:'开发工具',group:'软件与系统',topics:/开发工具|开发网站|\b(?:developer tools?|coding|frameworks?)\b/i},
 {id:'apps',label:'应用与品牌',group:'软件与系统'},
 {id:'hardware',label:'硬件设备',group:'通用素材',topics:/硬件|设备|电脑|显示器|服务器|\b(?:hardware|devices?|computers?|monitors?|servers?)\b/i},
 {id:'people',label:'人物与情绪',group:'通用素材',topics:/人物|用户|顾客|员工|程序员|\b(?:people|persons?|users?|customers?|employees?|programmers?)\b/i},
 {id:'places',label:'场景与建筑',group:'通用素材'},
 {id:'symbols',label:'常用图标',group:'通用素材'},
 {id:'office',label:'办公物件',group:'通用素材'},
] as const;
export type BrowseCategory=typeof browseCategories[number]['id'];
export function requestedBrowseCategories(prompt:string):Exclude<BrowseCategory,'all'>[] {
 const requested:Exclude<BrowseCategory,'all'>[]=browseCategories.flatMap(category => category.id !== 'all' && 'topics' in category && category.topics.test(prompt) ? [category.id] : []);
 if(/语言|\blanguages?\b/i.test(prompt)&&/程序员|编程|软件|代码|开发|\b(?:programmers?|developers?|software|coding)\b/i.test(prompt))requested.push('languages');
 return [...new Set(requested)];
}
export type BrowseGroup=Exclude<typeof browseCategories[number]['group'], ''>;
export const browseGroups=[...new Set(browseCategories.map(category=>category.group).filter((group): group is BrowseGroup => Boolean(group)))];
const specialtyCategories:Partial<Record<string,Exclude<BrowseCategory,'all'>>>={
 'floor-plan':'floor-plan','street-plan':'transport','traffic-signs':'transport',
 'playing-cards':'games','chess-set':'games','board-game':'games','music-notation':'music',
 'math-symbols':'math','math-teaching':'math','periodic-table':'chemistry',
 'chemistry-structures':'chemistry','chemistry-teaching':'chemistry',astronomy:'astronomy',anatomy:'biology',
 'deep-learning-diagrams':'machine-learning','industrial-pid':'industrial','signal-processing':'signal',
 'uml-er':'uml','uml-activity':'uml','uml-component':'uml','uml-deployment':'uml','integration-patterns':'integration',
 'chart-examples':'charts','business-canvases':'business-modeling','event-storming':'business-modeling',archimate:'business-modeling',
 'retail-hardware':'hardware','data-processing':'data',
};
const dataNames=/database|\b(?:Redis|PostgreSQL|MySQL|MongoDB|Cassandra|Neo4j|SQLite|Elasticsearch)\b/i;
const languageNames=/^(?:JavaScript|TypeScript|Python|Java|Kotlin|Scala|Swift|Dart|Go(?:lang)?|Rust|Ruby|PHP|Perl|Lua|SQL|HTML5?|CSS3?|Sass|C|C\+\+|C#|Csharp|Cplusplus|F#|R|Elixir|Haskell|Clojure|Erlang|Julia|Objective[- ]?C|Visual Basic)(?:\s+logo)?$/i;
const developmentNames=/^(?:Angular|Argo CD|BonitaSoft|Docker|Excalidraw|Firebase|Flux CD|Git(?:Hub|Lab)?|Kanoma|Kubernetes|Lobe AI|Micronaut|Next|Nx|Python|React|SmartBear|SoapUI|Svelte|TensorFlow|VSCode|Visual Studio|Vercel|Vue|PHP|Terraform|Spring|Quarkus|Knative|Camunda|Kotlin|OpenStack|Paketo|Steampipe|Terragrunt|Great Expectations|Atlantis|Active Directory|Azure DevOps|Microsoft Graph|Microsoft Power Virtual Agents)/i;

export function browseCategory(id:string):Exclude<BrowseCategory,'all'>|undefined {
 const item=catalogItems.get(id);
 if(!item)return;
 const {packId,itemIndex,name}=item;
 if(['developer-icons','logos','software-logos','data-science-logos'].includes(packId)&&languageNames.test(name))return 'languages';
 const specialty=specialtyCategories[packId];
 if(specialty)return specialty;
 if(packId==='computers')return 'hardware';
 if(packId==='system-symbols')return materialEcosystem(item) ?? 'architecture';
 if(packId==='database-engineering')return itemIndex===0?'people':'data';
 if(packId==='algorithms')return 'algorithms';
 if(packId==='awesome-icons')return 'symbols';
 if(['electrical','circuit-components'].includes(packId))return 'electrical';
 if(packId==='logic-gates')return 'logic';
 if(packId==='bpmn-notation'||(packId==='it'&&itemIndex>=26&&itemIndex<=43))return 'bpmn';
 if(packId==='dfd-notation')return 'dfd';
 if(packId==='biology')return 'biology';
 if(packId==='form-controls')return 'forms';
 if(packId==='web-components')return 'web';
 if(['lofi-ui','wireframe'].includes(packId))return 'ui';
 const ecosystem=materialEcosystem({name});
 if(ecosystem)return ecosystem;
 if(/^Azure logo$/i.test(name))return 'azure';
 if(/^Kubernetes$/i.test(name))return 'kubernetes';
 if(['virtual-machine','virtualization','rack-hardware'].includes(packId))return 'virtualization';
 if(packId==='aws-architecture'){
  if([32,34].includes(itemIndex))return 'development';
  if(itemIndex===97)return 'symbols';
  if(itemIndex===157)return 'data';
  return 'architecture';
 }
 if(['messaging-parts','vmware-network-details'].includes(packId))return 'architecture';
 if(packId==='office-objects')return [5,6,7,8,9,10,15].includes(itemIndex)?'hardware':'office';
 if(['people','expressive-people','drwnio-storytelling'].includes(packId))return 'people';
 if(packId==='network-locations')return 'places';
 if(packId==='drwnio-hardware')return 'hardware';
 if(packId==='architecture'){
  if([6,7].includes(itemIndex))return 'people';
  if([8,9].includes(itemIndex))return 'hardware';
  if(itemIndex===0)return 'apps';
  if([1,2].includes(itemIndex))return 'development';
  if(itemIndex===10)return 'symbols';
  return 'architecture';
 }
 if(packId==='it'){
  if([6,7,8,20,21,23].includes(itemIndex))return 'hardware';
  if([24,25].includes(itemIndex))return 'symbols';
  return [0,18].includes(itemIndex)?'data':'architecture';
 }
 if(packId==='developer-icons')return itemIndex<19?'data':'development';
 if(packId==='network')return [3,4].includes(itemIndex)?'architecture':'hardware';
 if(packId==='data-sources'){
  if(itemIndex===0)return 'development';
  if(itemIndex===2)return 'data';
  return itemIndex===3?'hardware':'architecture';
 }
 if(packId==='software-architecture'){
  if([1,2,4].includes(itemIndex))return 'data';
  if(itemIndex===6)return 'hardware';
  if(itemIndex===5)return 'web';
  return 'architecture';
 }
 if(packId==='system-design')return [0,3,7,8].includes(itemIndex)?'architecture':'data';
 if(packId==='software-logos')return [1,3,5,12].includes(itemIndex)?'data':'architecture';
 if(dataNames.test(name))return 'data';
 if(packId==='data-science-logos'||developmentNames.test(name))return 'development';
 return 'apps';
}
