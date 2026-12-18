import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import * as icons from 'lucide-react';
import {parseHTML} from 'linkedom';
import {parsePath,absolutize,normalize} from 'path-data-parser';
import {readFile,writeFile} from 'node:fs/promises';

const rows=[
 ['Waypoints','API gateway',['API网关','网关','API gateway'],'网络请求接入和分发；不是厂商产品标志。'],
 ['Network','Service registry',['服务注册中心','服务发现','service registry'],'多个相连节点，表示服务注册和发现。'],
 ['SlidersHorizontal','Configuration service',['配置中心','配置管理','configuration service'],'调节滑杆，表示配置参数管理。'],
 ['PanelsTopLeft','Web browser',['浏览器','网页','Web browser'],'带顶栏的浏览器窗口，表示网页访问端。'],
 ['ListOrdered','Message queue',['消息队列','事件队列','message queue'],'有顺序的消息列表，表示排队处理；不是特定中间件。'],
 ['CreditCard','Payment card',['支付','付款','银行卡','payment'],'带磁条的支付卡，不表示特定支付平台。'],
 ['ShoppingCart','Shopping cart',['购物车','购物篮','shopping cart'],'双轮购物车，表示购买商品。'],
 ['Package','Inventory package',['库存','包裹','商品包裹','inventory'],'封装纸箱，表示库存或包裹。'],
 ['Truck','Delivery truck',['配送','物流','货车','delivery'],'带车厢的货车，表示配送物流。'],
 ['ReceiptText','Order receipt',['订单','收据','订单单据','order receipt'],'带明细横线的收据，表示订单单据。'],
 ['Cable','OCI FastConnect',['FastConnect','OCI 专线','专线互联','private virtual circuit','DRG attachment'],'双端连接器与专线，表示 OCI 私有互联；不是 Oracle 官方产品标志。'],
 ["Server", "Application server", ["应用服务器", "app server"], "统一线描 · 应用服务器（Application server），通用符号。"],
 ["ServerCog", "Backend service", ["后端服务", "backend"], "统一线描 · 后端服务（Backend service），通用符号。"],
 ["Database", "Relational database", ["关系数据库", "SQL database"], "统一线描 · 关系数据库（Relational database），通用符号。"],
 ["DatabaseBackup", "Database backup", ["数据库备份", "backup database"], "统一线描 · 数据库备份（Database backup），通用符号。"],
 ["HardDrive", "Block storage", ["块存储", "disk volume"], "统一线描 · 块存储（Block storage），通用符号。"],
 ["Archive", "Object storage", ["对象存储", "blob storage"], "统一线描 · 对象存储（Object storage），通用符号。"],
 ["Folders", "File storage", ["文件存储", "file share"], "统一线描 · 文件存储（File storage），通用符号。"],
 ["MemoryStick", "In-memory cache", ["内存缓存", "cache server"], "统一线描 · 内存缓存（In-memory cache），通用符号。"],
 ["Table2", "Data warehouse", ["数据仓库", "warehouse"], "统一线描 · 数据仓库（Data warehouse），通用符号。"],
 ["Waves", "Data lake", ["数据湖", "lake storage"], "统一线描 · 数据湖（Data lake），通用符号。"],
 ["ScanSearch", "Search engine", ["搜索引擎", "search service"], "统一线描 · 搜索引擎（Search engine），通用符号。"],
 ["FileSearch", "Document retrieval", ["文档检索", "document search"], "统一线描 · 文档检索（Document retrieval），通用符号。"],
 ["ListFilter", "Data filtering", ["数据过滤", "filter stage"], "统一线描 · 数据过滤（Data filtering），通用符号。"],
 ["Combine", "Data aggregation", ["数据聚合", "aggregator"], "统一线描 · 数据聚合（Data aggregation），通用符号。"],
 ["Workflow", "Workflow engine", ["工作流引擎", "orchestrator"], "统一线描 · 工作流引擎（Workflow engine），通用符号。"],
 ["Split", "Load balancer", ["负载均衡", "traffic distribution"], "统一线描 · 负载均衡（Load balancer），通用符号。"],
 ["Globe", "Public internet", ["互联网", "internet"], "统一线描 · 互联网（Public internet），通用符号。"],
 ["Earth", "Content delivery network", ["内容分发网络", "CDN"], "统一线描 · 内容分发网络（Content delivery network），通用符号。"],
 ["Router", "Network router", ["路由器", "router"], "统一线描 · 路由器（Network router），通用符号。"],
 ["Cloud", "Cloud platform", ["云平台", "public cloud"], "统一线描 · 云平台（Cloud platform），通用符号。"],
 ["CloudUpload", "Data ingestion", ["数据接入", "data ingestion"], "统一线描 · 数据接入（Data ingestion），通用符号。"],
 ["CloudDownload", "File download", ["文件下载", "download service"], "统一线描 · 文件下载（File download），通用符号。"],
 ["CloudCog", "Managed service", ["托管服务", "cloud service"], "统一线描 · 托管服务（Managed service），通用符号。"],
 ["Container", "Application container", ["应用容器", "container runtime"], "统一线描 · 应用容器（Application container），通用符号。"],
 ["Boxes", "Container cluster", ["容器集群", "container orchestration"], "统一线描 · 容器集群（Container cluster），通用符号。"],
 ["Cpu", "Compute node", ["计算节点", "compute instance"], "统一线描 · 计算节点（Compute node），通用符号。"],
 ["CircuitBoard", "Edge device", ["边缘设备", "edge node"], "统一线描 · 边缘设备（Edge device），通用符号。"],
 ["RadioTower", "Wireless gateway", ["无线网关", "IoT gateway"], "统一线描 · 无线网关（Wireless gateway），通用符号。"],
 ["SatelliteDish", "Satellite link", ["卫星链路", "satellite connection"], "统一线描 · 卫星链路（Satellite link），通用符号。"],
 ["Wifi", "Wireless access point", ["无线接入点", "WiFi"], "统一线描 · 无线接入点（Wireless access point），通用符号。"],
 ["Monitor", "Desktop client", ["桌面客户端", "desktop app"], "统一线描 · 桌面客户端（Desktop client），通用符号。"],
 ["Smartphone", "Mobile client", ["移动客户端", "mobile app"], "统一线描 · 移动客户端（Mobile client），通用符号。"],
 ["Tablet", "Tablet device", ["平板电脑", "tablet"], "统一线描 · 平板电脑（Tablet device），通用符号。"],
 ["Terminal", "Command line", ["命令行", "CLI"], "统一线描 · 命令行（Command line），通用符号。"],
 ["AppWindow", "Web application", ["网页应用", "web app"], "统一线描 · 网页应用（Web application），通用符号。"],
 ["UserRound", "End user", ["终端用户", "end user"], "统一线描 · 终端用户（End user），通用符号。"],
 ["UsersRound", "User group", ["用户组", "user group"], "统一线描 · 用户组（User group），通用符号。"],
 ["ContactRound", "User profile", ["用户资料", "user profile"], "统一线描 · 用户资料（User profile），通用符号。"],
 ["BadgeCheck", "Identity verification", ["身份验证", "identity verification"], "统一线描 · 身份验证（Identity verification），通用符号。"],
 ["KeyRound", "Authentication service", ["认证服务", "authentication"], "统一线描 · 认证服务（Authentication service），通用符号。"],
 ["LockKeyhole", "Access control", ["访问控制", "authorization"], "统一线描 · 访问控制（Access control），通用符号。"],
 ["Fingerprint", "Single sign-on", ["单点登录", "SSO"], "统一线描 · 单点登录（Single sign-on），通用符号。"],
 ["Vault", "Secrets manager", ["密钥管理", "secret storage"], "统一线描 · 密钥管理（Secrets manager），通用符号。"],
 ["ShieldCheck", "Policy enforcement", ["策略执行", "policy engine"], "统一线描 · 策略执行（Policy enforcement），通用符号。"],
 ["BrickWall", "Firewall", ["防火墙", "network firewall"], "统一线描 · 防火墙（Firewall），通用符号。"],
 ["ScrollText", "Audit log", ["审计日志", "audit trail"], "统一线描 · 审计日志（Audit log），通用符号。"],
 ["Activity", "Monitoring", ["监控服务", "health monitoring"], "统一线描 · 监控服务（Monitoring），通用符号。"],
 ["ChartNoAxesCombined", "Analytics", ["数据分析", "analytics service"], "统一线描 · 数据分析（Analytics），通用符号。"],
 ["Gauge", "Performance metrics", ["性能指标", "metrics"], "统一线描 · 性能指标（Performance metrics），通用符号。"],
 ["Logs", "Log collection", ["日志采集", "log collector"], "统一线描 · 日志采集（Log collection），通用符号。"],
 ["BellRing", "Alert service", ["告警服务", "alerting"], "统一线描 · 告警服务（Alert service），通用符号。"],
 ["Mail", "Email service", ["邮件服务", "email notification"], "统一线描 · 邮件服务（Email service），通用符号。"],
 ["MessageSquare", "Chat service", ["聊天服务", "chat server"], "统一线描 · 聊天服务（Chat service），通用符号。"],
 ["Send", "Push notification", ["消息推送", "push notification"], "统一线描 · 消息推送（Push notification），通用符号。"],
 ["Webhook", "Webhook endpoint", ["回调接口", "webhook"], "统一线描 · 回调接口（Webhook endpoint），通用符号。"],
 ["Radio", "Event broadcast", ["事件广播", "event bus"], "统一线描 · 事件广播（Event broadcast），通用符号。"],
 ["MessagesSquare", "Message broker", ["消息代理", "message broker"], "统一线描 · 消息代理（Message broker），通用符号。"],
 ["Repeat2", "Retry queue", ["重试队列", "retry queue"], "统一线描 · 重试队列（Retry queue），通用符号。"],
 ["Inbox", "Dead letter queue", ["死信队列", "DLQ"], "统一线描 · 死信队列（Dead letter queue），通用符号。"],
 ["Timer", "Rate limiter", ["限流器", "rate limiting"], "统一线描 · 限流器（Rate limiter），通用符号。"],
 ["CalendarClock", "Scheduled job", ["定时任务", "cron job"], "统一线描 · 定时任务（Scheduled job），通用符号。"],
 ["Cog", "Background worker", ["后台任务", "worker process"], "统一线描 · 后台任务（Background worker），通用符号。"],
 ["GitBranch", "Source repository", ["代码仓库", "source control"], "统一线描 · 代码仓库（Source repository），通用符号。"],
 ["GitPullRequest", "Pull request", ["合并请求", "merge request"], "统一线描 · 合并请求（Pull request），通用符号。"],
 ["Hammer", "Build service", ["构建服务", "build pipeline"], "统一线描 · 构建服务（Build service），通用符号。"],
 ["PackageCheck", "Artifact registry", ["制品库", "artifact repository"], "统一线描 · 制品库（Artifact registry），通用符号。"],
 ["FlaskConical", "Test runner", ["测试执行器", "test suite"], "统一线描 · 测试执行器（Test runner），通用符号。"],
 ["Rocket", "Deployment", ["部署发布", "release pipeline"], "统一线描 · 部署发布（Deployment），通用符号。"],
 ["Bot", "AI agent", ["智能体", "AI assistant"], "统一线描 · 智能体（AI agent），通用符号。"],
 ["BrainCircuit", "Language model", ["大语言模型", "LLM"], "统一线描 · 大语言模型（Language model），通用符号。"],
 ["BookOpen", "Knowledge base", ["知识库", "knowledge base"], "统一线描 · 知识库（Knowledge base），通用符号。"],
 ["FileText", "Document", ["文档文件", "text document"], "统一线描 · 文档文件（Document），通用符号。"],
 ["FileJson", "JSON payload", ["JSON数据", "JSON file"], "统一线描 · JSON数据（JSON payload），通用符号。"],
 ["FileCode", "Source file", ["源代码文件", "code file"], "统一线描 · 源代码文件（Source file），通用符号。"],
 ["Image", "Image asset", ["图片资源", "image file"], "统一线描 · 图片资源（Image asset），通用符号。"],
 ["Video", "Video stream", ["视频流", "video service"], "统一线描 · 视频流（Video stream），通用符号。"],
 ["Mic", "Audio input", ["音频输入", "microphone"], "统一线描 · 音频输入（Audio input），通用符号。"],
 ["Languages", "Translation", ["翻译服务", "translation service"], "统一线描 · 翻译服务（Translation），通用符号。"],
 ["MapPin", "Location service", ["定位服务", "geolocation"], "统一线描 · 定位服务（Location service），通用符号。"],
 ["Warehouse", "Warehouse facility", ["物流仓库", "fulfillment center"], "统一线描 · 物流仓库（Warehouse facility），通用符号。"],
 ["Store", "Retail store", ["零售门店", "storefront"], "统一线描 · 零售门店（Retail store），通用符号。"],
 ["Wallet", "Digital wallet", ["电子钱包", "e-wallet"], "统一线描 · 电子钱包（Digital wallet），通用符号。"],
 ["Landmark", "Bank", ["银行", "banking service"], "统一线描 · 银行（Bank），通用符号。"],
 ["Ticket", "Ticket service", ["票务服务", "ticketing"], "统一线描 · 票务服务（Ticket service），通用符号。"],
 ["QrCode", "QR code", ["二维码", "QR scanner"], "统一线描 · 二维码（QR code），通用符号。"],
 ["Printer", "Printer", ["打印机", "print service"], "统一线描 · 打印机（Printer），通用符号。"],
 ["Headphones", "Customer support", ["客户服务", "customer service"], "统一线描 · 客户服务（Customer support），通用符号。"],
];
export const systemSymbolDefinitions=Object.fromEntries(rows.map(([,name,aliases,appearance],i)=>[
 `lib-system-symbols-${i}`,{active:true,name,aliases,appearance,family:`system-symbols-${i}`,introducedIn:i>10?23:i===10?22:21,tintable:true}
]));

function pathStrokes(d){
 const strokes=[];let points=[],current=[0,0],start=[0,0];
 const flush=()=>{if(points.length>1)strokes.push(points);points=[];};
 for(const {key,data} of normalize(absolutize(parsePath(d)))){
  if(key==='M'){flush();current=data;start=data;points=[data];}
  if(key==='L'){current=data;points.push(data);}
  if(key==='Z'){points.push(start);current=start;}
  if(key==='C'){
   const [x,y]=current,[a,b,c,e,f,g]=data;
   for(let n=1;n<=16;n++){const t=n/16,u=1-t;points.push([u*u*u*x+3*u*u*t*a+3*u*t*t*c+t*t*t*f,u*u*u*y+3*u*u*t*b+3*u*t*t*e+t*t*t*g]);}
   current=[f,g];
  }
 }
 flush();return strokes;
}
export function parts(svg,id){
 const {document}=parseHTML(svg);const elements=[];
 for(const node of document.querySelectorAll('path,circle,rect,line,polyline,polygon,ellipse')){
  const number=key=>Number(node.getAttribute(key)||0),type=node.localName;
  const common={id:`${id}-${elements.length}`,strokeColor:'#364152',backgroundColor:'transparent',fillStyle:'solid',strokeWidth:1.5,roughness:1,opacity:100,angle:0,groupIds:[id],seed:elements.length+1};
  if(['circle','ellipse','rect'].includes(type)){
   const circle=type!=='rect',rx=type==='circle'?number('r'):number('rx'),ry=type==='circle'?rx:number('ry');
   elements.push({...common,type:circle?'ellipse':'rectangle',x:(circle?number('cx')-rx:number('x'))*3,y:(circle?number('cy')-ry:number('y'))*3,width:(circle?rx*2:number('width'))*3,height:(circle?ry*2:number('height'))*3,...(!circle&&number('rx')?{roundness:{type:3}}:{})});continue;
  }
  const d=type==='path'?node.getAttribute('d'):type==='line'?`M${number('x1')} ${number('y1')}L${number('x2')} ${number('y2')}`:`M${node.getAttribute('points')}${type==='polygon'?'Z':''}`;
  for(const points of pathStrokes(d)){
   const [x,y]=points[0],relative=points.map(([px,py])=>[+(3*(px-x)).toFixed(4),+(3*(py-y)).toFixed(4)]);
   elements.push({...common,id:`${id}-${elements.length}`,type:'line',x:x*3,y:y*3,points:relative,width:Math.max(...relative.map(p=>p[0]))-Math.min(...relative.map(p=>p[0])),height:Math.max(...relative.map(p=>p[1]))-Math.min(...relative.map(p=>p[1])),startArrowhead:null,endArrowhead:null});
  }
 }
 return elements;
}
export async function appendSystemSymbols(catalog){
 const libraryItems=rows.map(([icon],i)=>({id:`community-system-symbols-${i}`,status:'unpublished',created:1,elements:parts(renderToStaticMarkup(React.createElement(icons[icon])),`system-symbols-${i}`)}));
 await writeFile('public/libraries/system-symbols.excalidrawlib',JSON.stringify({type:'excalidrawlib',version:2,source:'https://lucide.dev',libraryItems}));
 const license=await readFile('node_modules/lucide-react/LICENSE','utf8');await writeFile('public/libraries/LICENSE-lucide',license);
 catalog.packs.push({id:'system-symbols',name:'系统与业务符号',url:'/libraries/system-symbols.excalidrawlib',source:'https://github.com/lucide-icons/lucide/tree/0.468.0',license:'ISC',licenseUrl:'/libraries/LICENSE-lucide',authors:[{name:'Lucide contributors',url:'https://lucide.dev'}],seedVersion:23});
 rows.forEach(([,name],i)=>catalog.items.push({id:`lib-system-symbols-${i}`,packId:'system-symbols',itemIndex:i,name,width:72,height:72}));
}
