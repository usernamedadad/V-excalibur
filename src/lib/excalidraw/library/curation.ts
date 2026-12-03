import { libraryCatalog } from './catalog';
import { genericIllustrationPolicy } from './genericIllustrations';
import {builtinDefinition} from './builtinSelection';
import {materialEcosystem,requestedMaterialEcosystems,type MaterialEcosystem} from './productScope';

type Category = 'technical' | 'software' | 'network' | 'networkHardware' | 'containers' | 'ui' | 'files' | 'documents' | 'media' | 'people' | 'bpmn' | 'dfd' | 'security' | 'charts' | 'mail' | 'biology' | 'electrical' | 'locations' | Exclude<MaterialEcosystem,'kubernetes'>;
const sourceItems=new Map(libraryCatalog.items.map(item=>[item.id,item]));
export type MaterialPolicy = { common?: boolean; categories?: Category[]; defaultVariant?: boolean; contextRequired?: boolean;
  family?: string; priority?: number; name?: string; aliases?: string[]; appearance?: string; explicitTerms?: string[];
  depictionFor?: RegExp; captionNames?: string[] };

const contexts: Record<Exclude<Category,MaterialEcosystem>, RegExp> = {
  technical: /微服务|软件|后端|服务端|数据库|技术架构|系统架构|数据平台|监控架构|消息队列|中间件|容器|向量|嵌入|检索增强|知识库|\b(?:API|BFF|RAG|embedding|retrieval augmented generation|backend|software|database|microservices?|devops)\b/i,
  software: /技术栈|开发工具|编程语言|前端框架|软件生态|工具链|持续集成|开源组件|\b(?:IDE|frameworks?|CI.?CD|devops|toolchain)\b/i,
  network: /网络|通信|网关|路由|负载均衡|防火墙|接入层|\b(?:network|router|gateway|VPN|LAN)\b/i,
  networkHardware: /网络拓扑|局域网|交换机|路由器|网线|网络硬件|网络设备|机房布线|\b(?:network topology|LAN|WAN|network hardware)\b/i,
  containers: /容器|云原生|容器编排|\b(?:k8s|kubernetes)\b/i,
  ui: /界面|原型|表单|交互设计|网站设计|网页设计|页面设计|\b(?:UI|UX|wireframes?|mockups?)\b/i,
  files: /文件|附件|文档格式|文件格式|文件类型|\b(?:files?|attachments?|filetypes?)\b/i,
  documents: /文档|资料|文章|论文|语料|知识库|文献|文本|离线索引|\b(?:documents?|corpus|text|indexing|ingestion|knowledge base)\b/i,
  media: /音频|视频|音乐|媒体|摄像|麦克风|扬声器|图片|图像|照片|\b(?:audio|video|music|media|microphone|speaker|image|photo|camera)\b/i,
  people: /手绘人物|人物插画|卡通人物|火柴人|女孩|男孩|老人|情绪|\b(?:stickman|characters?|girl|grandma|emotions?)\b/i,
  bpmn: /\bBPMN\b|业务流程建模|流程符号|事件网关/i,
  dfd: /\bDFD\b|数据流图|\bdata flow diagram\b/i,
  security: /网络安全|信息安全|安全架构|鉴权|权限|认证|密码|加密|密钥|\b(?:security|auth|authentication|encryption|password)\b/i,
  charts: /统计|报表|仪表盘|数据分析|饼图|柱状图|折线图|\b(?:charts?|reports?|dashboard|analytics|statistics)\b/i,
  mail: /邮件|邮箱|信封|信件|\b(?:email|e-mail|mail|envelope|letter)\b/i,
  biology: /生物学|生物科普|生命科学|微生物|动物细胞|细菌结构|病毒结构|人脑|脑部|\b(?:biology|microbiology|bacteria|biological virus|animal cell|human brain)\b/i,
  electrical: /电气|电路|电力|电网|光伏|变压器|互感器|电容|电感|电阻|逻辑门|与非门|或非门|异或门|同或门|二极管|交流电源|接地符号|\b(?:electrical|photovoltaic|transformer|inductor|resistor|circuit diagram|logic gates?)\b/i,
  locations: /办公楼|公司总部|企业总部|城市|城镇|住宅|房屋|数据中心|机房|\b(?:office building|headquarters|city|datacenter|data center|detached house)\b/i,
};
export function materialContexts(prompt: string) {
  const scopes=new Set<Category>((Object.keys(contexts) as (keyof typeof contexts)[]).filter(category=>contexts[category].test(prompt)));
  for(const ecosystem of requestedMaterialEcosystems(prompt))scopes.add(ecosystem==='kubernetes'?'containers':ecosystem);
  return scopes;
}

// Stable catalogue IDs: this changes AI exposure, never pack order or saved artwork.
const reviewed: Record<string, MaterialPolicy> = {
  'lib-architecture-6': { common: true, priority: 20, aliases: ['用户', '人物'], depictionFor: /用户|人物|人员|员工|读者|访客|\b(?:user|person|employee|visitor)\b/i },
  'lib-it-20': { categories: ['technical'], priority: 20, aliases: ['服务器'], depictionFor: /服务器|机箱|主机部署|\bservers?\b/i,
    appearance: '正面立式服务器机箱和 Server 字样。' },
  'lib-it-17': { categories: ['technical'], priority: 20, aliases: ['云', '云服务'], depictionFor: /云朵|云服务|云平台|公有云|\bcloud\b/i,
    appearance: '普通云朵轮廓和 Cloud 字样，不是带云标记的文件。' },
  'lib-software-architecture-1': { categories: ['technical'], aliases: ['数据库', '数据存储'], depictionFor: /数据库|数据存储|向量库|向量检索|离线索引|\b(?:database|data store|vector|RAG|indexing)\b|retrieval augmented generation/i,
    appearance: '蓝色圆柱、双层存储分段与指示点，表示数据库。' },
  'lib-it-29': { categories: ['mail'], family: 'mail-envelope', priority: 10, appearance: '圆圈里的信封，表示消息或邮件符号，没有消息队列的专用外形。' },
  'lib-it-3': { categories: ['mail'], family: 'mail-envelope', priority: 20, aliases: ['邮件', '电子邮件'] },
  'lib-architecture-10': { categories: ['mail'], family: 'mail-envelope' },
  'lib-data-sources-4': { categories: ['mail'], family: 'mail-envelope' },
  'lib-architecture-7': { common: true, aliases: ['用户组', '团队'], depictionFor: /用户组|多人|人群|团队|\b(?:users|people|team)\b/i,
    appearance: '多个人物组成的人群和 Users 字样，没有具体职业特征。' },
  'lib-architecture-8': { categories: ['technical', 'network', 'ui'], name: 'Smartphone',
    captionNames: ['Device'],
    aliases: ['手机', '智能手机', 'mobile phone'], explicitTerms: ['Smartphone', '手机', 'mobile phone'],
    depictionFor: /手机|移动端|移动\s*App|\b(?:smartphone|mobile|iOS|Android)\b/i,
    appearance: '带屏幕、应用窗口和圆形 Home 键的竖向手机，源图下方有 Device 字样；不是任意设备或仪器。' },
  'lib-it-22': { categories: ['technical', 'network', 'ui'], name: 'Smartphone in circle',
    captionNames: ['Device'],
    aliases: ['圆形底手机', '智能手机', 'mobile phone'], explicitTerms: ['Smartphone', '手机', 'mobile phone'],
    depictionFor: /手机|移动端|移动\s*App|\b(?:smartphone|mobile|iOS|Android)\b/i,
    appearance: '圆形底中的手机，带屏幕、应用窗口和圆形 Home 键，源图含 Device 字样；不是任意设备或仪器。' },
  'lib-it-9': { categories: ['technical'], aliases: ['模型', '神经网络'], depictionFor: /模型|神经网络|\b(?:model|LLM|RAG|embedding)\b|retrieval augmented generation/i,
    appearance: '多个圆形节点由线连接而成的网络和 Model 字样，表示抽象模型。' },
  'lib-it-10': { categories: ['technical', 'network'], aliases: ['网络'],depictionFor:/网络拓扑|组织结构|层次结构|网络结构|\b(?:network topology|hierarchy|org chart)\b/i },
  'lib-it-11': { categories: ['network'], aliases: ['互联网'] },
  'lib-it-16': { categories: ['network', 'security'], aliases: ['防火墙'], appearance: '盾牌外形和 Firewall 字样，表示防护对象。' },
  'lib-it-24': { categories: ['technical', 'ui'], aliases: ['设置','配置中心'],depictionFor:/设置|配置(?:中心|管理|参数)|\b(?:settings|configuration|config)\b/i, appearance: '齿轮轮廓和 Settings 字样，表示设置或配置。' },
  'lib-it-30': { defaultVariant: false, aliases: ['计时器', '定时器'], name: 'Timer' },
  'lib-it-44': { defaultVariant: false, aliases: ['注释'], name: 'Comment' },
  'lib-tool-logos-0': { categories: ['technical', 'software'], aliases: ['MySQL数据库'], appearance: '海豚轮廓及 MySQL 品牌文字，是产品标志，不是数据库容器外形。' },
  'lib-it-21': { categories: ['technical', 'ui'], aliases: ['计算机', '电脑'], depictionFor: /计算机|电脑|桌面端|浏览器|\b(?:Web|desktop|computer|PC|host)\b/i,
    appearance: '桌面计算机外形和 Host 字样。' },
  'lib-it-4': { categories: ['media'], aliases: ['音频', '声音'], appearance: '单个音符图案，表示声音或音乐。' },
  'lib-it-25': { categories: ['security'], defaultVariant: false, aliases: ['钥匙', '密钥'], appearance: '实体钥匙图案和 Key 字样。' },
  'lib-it-0': { categories: ['files', 'documents'], aliases: ['文档', '文件'],depictionFor:/文档|资料|文章|语料|离线索引|\b(?:document|documents|corpus|RAG|indexing)\b/i, appearance: '一张带折角的纸张和 Document 字样，表示单个文档对象。' },
  'lib-developer-icons-1': { categories: ['files', 'documents'], aliases: ['文档集合', '多份文档', '文档集'],
    depictionFor:/文档|资料|文章|语料|离线索引|\b(?:documents?|corpus|RAG|indexing)\b/i,appearance: '三张前后叠放的纸张、纸面横线和 Documents 字样，表示一组文档。' },
  'lib-data-sources-2': { categories: ['technical'], aliases: ['多种数据来源', '多源接入'],
    appearance: 'HTTP、Kafka、GraphQL、邮件和 FTP 等不同来源与箭头组成的复合图案，包含多种小图形；不是单独的一组纸质文档。' },
  'lib-it-1': { categories: ['media'], aliases: ['图片', '图像'], appearance: '含山形的图片占位框和 Image 字样，表示图片对象。' },
  'lib-it-2': { categories: ['files'], aliases: ['文件夹'], appearance: '文件夹轮廓和 Folder 字样，表示文件容器。' },
  'lib-it-7': { categories: ['media'], aliases: ['相机', '摄像头'], appearance: '相机轮廓和 Camera 字样。' },
  'lib-it-14': { categories: ['charts'], aliases: ['饼图'], appearance: '圆形分块统计图和 Pie chart 字样。' },
  'lib-it-15': { categories: ['charts'], aliases: ['柱状图'], appearance: '竖向柱状统计图和 Bar chart 字样。' },
  'lib-developer-icons-9': { categories: ['files'], name: 'Cloud file', family: 'cloud-file', aliases: ['云文件'],
    explicitTerms: ['cloud file', '云文件'], appearance: '带折角的蓝色文件纸张，内含云朵标记，下方 Cloud 字样。' },
  'lib-developer-icons-2': { categories: ['files'], name: 'Envelope with letter', family: 'letter-file', aliases: ['信纸', '信封与信纸'],
    explicitTerms: ['envelope with letter', '信封与信纸'], appearance: '打开的粉色信封和一张信纸，下方 Message 字样。' },
  'lib-developer-icons-14': { categories: ['files'], name: 'Search file', aliases: ['文件搜索'], explicitTerms: ['search file', '文件搜索'],
    appearance: '带折角的文件纸张及放大镜，下方 Search 字样。' },
  'lib-wireframe-41': { categories: ['ui'], name: 'Search', family: 'search', priority: 20, aliases: ['搜索', '检索'], appearance: '普通放大镜轮廓，没有文件纸张背景。' },
  'lib-network-0': { categories: ['network'], family: 'computer-3d' },
  'lib-network-1': { categories: ['network'], family: 'computer-3d' },
  'lib-network-2': { categories: ['network'], family: 'computer-3d', priority: 10 },
};
const commonIt = new Set([0, 1, 2, 7, 10, 11, 14, 15, 16, 18, 24, 30, 44]);
const commonTech = new Set(['Docker', 'Kafka', 'Kubernetes', 'MySQL', 'GraphQL']);
const uiDefaults = new Set([0, 1, 3, 7, 15, 18, 22, 24, 25, 26, 31, 33, 34, 35, 36, 41, 45, 46, 49, 54, 55, 57, 59, 60, 64, 65, 68]);

function originalMaterialPolicy(id: string): MaterialPolicy | undefined {
  const item = sourceItems.get(id);
  if (!item) return;
  if (['awesome-icons','algorithms','database-engineering','computers'].includes(item.packId)) return { categories: [] };
  if(item.packId==='it'&&item.itemIndex>=28&&item.itemIndex<=43)return {...reviewed[id],categories:['bpmn'],defaultVariant:true,
    name:`BPMN ${item.name}`,explicitTerms:[`BPMN ${item.name}`],contextRequired:true,
    appearance:'BPMN 业务流程建模符号；仅用于明确的 BPMN 图，不是普通装饰图案或 API 网关。'};
  if(item.packId==='architecture'&&[3,4,5].includes(item.itemIndex))return {categories:['aws'],explicitTerms:[item.name]};
  if(item.packId==='network'&&item.itemIndex!==0)return {...reviewed[id],categories:['networkHardware'],contextRequired:true};
  if (reviewed[id]) return reviewed[id];
  if(item.packId==='system-symbols')return {categories:['technical'],defaultVariant:true};
  const index = item.itemIndex;
  if (item.packId === 'generic-illustrations') return genericIllustrationPolicy(index);
  if (item.packId === 'it') {
    if (commonIt.has(index)) return { common: true };
    if (index >= 26) return { categories: ['bpmn'], name: `BPMN ${item.name}`,
      explicitTerms: [`BPMN ${item.name}`], appearance: 'BPMN 业务流程符号；网关符号表示流程判断，不是 API 网关服务器。' };
    return { categories: ['media'] };
  }
  if (item.packId === 'wireframe') {
    const kind = /checkbox/i.test(item.name) ? '复选框' : /radio/i.test(item.name) ? '单选框' : /toggle/i.test(item.name) ? '开关' : /text field/i.test(item.name) ? '输入框' : /dropdown/i.test(item.name) ? '下拉框' : '';
    const state = /disabled/i.test(item.name) ? '禁用' : /selected/i.test(item.name) ? '选中' : '';
    return { categories: ['ui'], defaultVariant: uiDefaults.has(index),
      aliases: state && kind ? [`${state}${kind}`, `${state}的${kind}`] : [] };
  }
  if (item.packId === 'kubernetes') return { categories: ['containers'], name: `Kubernetes ${item.name}`,
    family: `kubernetes-${item.name}`, explicitTerms: [`Kubernetes ${item.name}`, `k8s ${item.name}`] };
  if (item.packId === 'azure') return { categories: ['azure'], name: item.name.startsWith('Azure ')?item.name:`Azure ${item.name}`,
    explicitTerms: [`Azure ${item.name}`, ...(['Key Vault', 'Application Insights', 'Azure DevOps'].includes(item.name) ? [item.name] : []),
      ...(item.name === 'SQL Database' ? ['Azure SQL'] : [])] };
  if (item.packId === 'aws') return { categories: ['aws'], defaultVariant: index !== 3 };
  if (item.packId === 'aws-serverless') return { categories: ['aws'] };
  if (item.packId === 'aws-architecture') return { categories: ['aws'] };
  if (item.packId === 'google-cloud') return { categories: ['gcp'] };
  if (item.packId.startsWith('azure-')) return { categories: ['azure'] };
  if (item.packId === 'k8s-resources') return { categories: ['containers'] };
  if (item.packId === 'vmware-platform') return { categories: ['vmware'] };
  if (item.packId === 'oracle-cloud') return { categories: ['oci'] };
  if (item.packId === 'vmware-network-details' && index===0) return { categories: ['network'] };
  const ecosystem=materialEcosystem(item);
  if(ecosystem)return {categories:[ecosystem==='kubernetes'?'containers':ecosystem]};
  if (item.packId === 'bpmn-notation') return { categories: ['bpmn'], contextRequired: true };
  if (item.packId === 'dfd-notation') return { categories: ['dfd'], contextRequired: true };
  if (['logic-gates','circuit-components'].includes(item.packId)) return { categories: ['electrical'], contextRequired: true };
  if (item.packId === 'biology') return { categories: ['biology'] };
  if (item.packId === 'electrical') return { categories: ['electrical'],contextRequired:true };
  if (item.packId === 'network-locations') return { categories: ['locations'] };
  if (item.packId === 'expressive-people') return { categories: ['people'] };
  if (item.packId === 'drwnio-storytelling') return { categories: ['people'] };
  if (item.packId === 'drwnio-hardware') return { categories: ['technical'] };
  if (item.packId === 'people') return { categories: ['people'] };
  if(item.packId==='developer-icons'&&index<19){
    const meanings:Record<number,string[]>={3:['碎纸机','销毁文档','shredder'],4:['剪贴板','clipboard'],5:['纸质笔记本','记事本','notebook','notes'],6:['表格文件','电子表格文件','spreadsheet file'],7:['附件','attachment'],11:['压缩包','zip'],12:['视频文件','movie file'],13:['加密文件','password file'],15:['代码文件','code file'],16:['共享文件','share file'],17:['上传文件','upload file'],18:['下载文件','download file']};
    const words=meanings[index];if(words)return {categories:['files','documents'],aliases:words,explicitTerms:words};
  }
  if (item.packId === 'developer-icons') return { categories: [index < 40 ? 'files' : 'software'] };
  if (item.packId === 'network') return { categories: ['network'] };
  if (commonTech.has(item.name)) return { categories: ['technical', 'software', 'containers'] };
  if (item.packId === 'architecture') return { categories: ['network', 'technical'] };
  if (item.packId === 'data-sources') return { categories: ['technical'] };
  return { categories: ['software'] };
}

export function materialPolicy(id:string):MaterialPolicy|undefined {
  const original=originalMaterialPolicy(id),definition=builtinDefinition(id);
  if(!definition)return original;
  return {...original,family:definition.family,...(definition.priority?{priority:definition.priority}:{}),...(definition.name?{name:definition.name}:{}),
    ...(definition.aliases?{aliases:definition.aliases}:{}),...(definition.appearance?{appearance:definition.appearance}:{}),
    ...(definition.depictionTerms?{explicitTerms:definition.depictionTerms}:{}),
    ...(definition.name&&/^(?:Kubernetes|Azure|AWS) /.test(definition.name)?{name:definition.name}:{})};
}

export function inMaterialScope(policy: MaterialPolicy | undefined, categories: Set<Category>) {
  return !policy || policy.common || policy.defaultVariant !== false && policy.categories?.some(category => categories.has(category));
}
