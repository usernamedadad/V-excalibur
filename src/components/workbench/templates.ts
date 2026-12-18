import { Database } from 'lucide-react';
import { Blocks, BookOpen, Network, Palette, Workflow } from '@/components/ui/SketchIcons';
import type { EditorMode } from '@/lib/shared/types';

export const templateGroups = [
  { id: 'systems', zh: '架构与系统', en: 'Systems', icon: Network },
  { id: 'process', zh: '流程与规划', en: 'Processes', icon: Workflow },
  { id: 'interface', zh: '界面与组件', en: 'Interfaces', icon: Blocks },
  { id: 'data', zh: '数据与结构', en: 'Data and structures', icon: Database },
  { id: 'knowledge', zh: '教学与空间', en: 'Learning and spaces', icon: BookOpen },
  { id: 'creative', zh: '创意绘图', en: 'Creative drawing', icon: Palette },
] as const;

type Group = typeof templateGroups[number]['id'];
type Localized = [zh: string, en: string];
export type DrawingTemplate = {
  id: string; group: Group; mode: EditorMode; title: Localized; prompt: Localized;
  preview: string;
  animation?: string;
  nativeFile?: string;
  archived?: boolean;
  mcpOnly?: boolean;
};

const definitions: (Omit<DrawingTemplate, 'preview'> & { preview?: string })[] = [
  {id:'mcp-optim',mcpOnly:true,group:'knowledge',mode:'excalidraw',title:['优化算法选择指南','Algorithm selection'],
    preview:'/readme/mcp-optim.png',nativeFile:'/readme/mcp-optim.excalidraw',
    prompt:['用曲线解释常见优化失败，画出算法选择树和速查表。','Illustrate optimization pitfalls with curves, a decision tree and a solver guide.']},
  {id:'mcp-power',mcpOnly:true,group:'interface',mode:'excalidraw',title:['移动端产品原型','Mobile wireframes'],
    preview:'/readme/mcp-power.png',nativeFile:'/readme/mcp-power.excalidraw',
    prompt:['为小店画六个手机页面，记录电费、燃油、续航和成本。','Sketch six mobile screens for electricity, fuel, battery runtime and costs.']},
  {id:'mcp-feedback',mcpOnly:true,group:'process',mode:'excalidraw',title:['用户反馈流程','Feedback workflow'],
    preview:'/readme/mcp-feedback.png',nativeFile:'/readme/mcp-feedback.excalidraw',
    prompt:['画出反馈提交、校验、保存和人工复核后的邮件通知。','Show submission, validation, storage and notification after review.']},
  {id:'civic-flow',mcpOnly:true,group:'process',mode:'excalidraw',title:['城市清运流程','City cleanup workflow'],
    preview:'/readme/mcp-safai.png',nativeFile:'/readme/mcp-safai.excalidraw',
    prompt:['用手绘图讲清街道垃圾清运流程。按上报、清运与核验、结算分区。市民拍照提交，司机清运后上传照片，市民验收。7 天未处理转管理员复核。通过后记账，积分只发一次。','Sketch a city cleanup workflow in three stages. A resident reports litter, a driver uploads a cleanup photo, and the resident verifies it. Escalate after seven days. Credit points once after approval.']},
  {id:'receipt-ocr',group:'systems',mode:'excalidraw',title:['收据 OCR 架构','Receipt OCR architecture'],
    preview:'/showcase/receipt-architecture.png',nativeFile:'/showcase/receipt-architecture.excalidraw',
    prompt:[
      '画一张收据识别平台的技术架构总览图：前端是用 Next.js App Router 做的可安装网页应用（PWA）；后端用 Supabase 做登录认证、数据库（带行级权限控制）、文件存储、实时更新和边缘函数。收据文字识别优先用 Gemini，失败时用 OpenAI 兜底。AWS 上的收据处理流程异步运行，用 S3 存文件、SQS 排队、Lambda 执行任务，并用 CDK 部署这些资源。',
      'Architecture overview with a diagram: Next.js App Router PWA, Supabase (Auth, Postgres with RLS, Storage, Realtime, Edge Functions), OCR with Gemini/OpenAI fallback, async receipt pipeline on AWS (S3/SQS/Lambda via CDK).',
    ]},
  {id:'plugin-map',mcpOnly:true,group:'systems',mode:'excalidraw',title:['桌面插件架构','Desktop plugin architecture'],
    preview:'/readme/mcp-omni.png',nativeFile:'/readme/mcp-omni.excalidraw',
    prompt:['画出桌面界面通过 Tauri 核心调用 Python 插件的过程。标明主题、插件目录和 SDK，用双向箭头表示标准输入输出。独立的云服务放在调用链外。','Draw a desktop UI calling a Python plugin through Tauri. Include themes, the plugin directory and SDK. Show bidirectional standard I/O and keep the cloud service separate.']},
  {id:'azure-aks',group:'systems',mode:'excalidraw',title:['Azure AKS 微服务架构','Azure AKS microservices architecture'],preview:'/gallery/azure-aks.png',nativeFile:'/gallery/azure-aks.excalidraw',prompt:['Draw Azure AKS architecture for microservices: AKS cluster, Application Gateway for Containers, Ingress, Deployments, Redis StatefulSet, HPA, ConfigMap, Secret, Virtual Network.','Draw Azure AKS architecture for microservices: AKS cluster, Application Gateway for Containers, Ingress, Deployments, Redis StatefulSet, HPA, ConfigMap, Secret, Virtual Network.']},
  {id:'oci-azure-hybrid',group:'systems',mode:'excalidraw',title:['OCI × Azure 混合云架构','OCI + Azure hybrid cross-cloud architecture'],preview:'/gallery/oci-azure-hybrid.png',nativeFile:'/gallery/oci-azure-hybrid.excalidraw',prompt:['Draw OCI + Azure hybrid cross-cloud architecture: application on Azure, OCI Autonomous Database, FastConnect peering.','Draw OCI + Azure hybrid cross-cloud architecture: application on Azure, OCI Autonomous Database, FastConnect peering.']},
  {id:'vpc-web-app',group:'systems',mode:'excalidraw',title:['VPC 三层 Web 应用','Three-tier web application in a VPC'],preview:'/gallery/vpc-web-app.png',nativeFile:'/gallery/vpc-web-app.excalidraw',prompt:['Draw a three-tier web application in a VPC (10.0.0.0/16): users connect through the Internet to a firewall and load balancer in the public subnet (10.0.1.0/24), then to an autoscaled application tier without public IPs in the private subnet (10.0.2.0/24). Place a Multi-AZ relational database and cache in the data subnet (10.0.3.0/24). Show object storage accessed through a private service endpoint. Label the subnets and traffic directions.','Draw a three-tier web application in a VPC (10.0.0.0/16): users connect through the Internet to a firewall and load balancer in the public subnet (10.0.1.0/24), then to an autoscaled application tier without public IPs in the private subnet (10.0.2.0/24). Place a Multi-AZ relational database and cache in the data subnet (10.0.3.0/24). Show object storage accessed through a private service endpoint. Label the subnets and traffic directions.']},
  {id:'release-mindmap',group:'process',mode:'excalidraw',title:['产品发布规划思维导图','Product release mind map'],preview:'/gallery/release-mindmap.png',nativeFile:'/gallery/release-mindmap.excalidraw',prompt:['Draw a mind map for planning a product launch: goals, audience, messaging, channels, timeline, budget and metrics, each with a few ideas.','Draw a mind map for planning a product launch: goals, audience, messaging, channels, timeline, budget and metrics, each with a few ideas.']},
  {id:'kubernetes-shop',group:'systems',mode:'excalidraw',title:['Kubernetes 网店部署','Web shop on Kubernetes'],preview:'/gallery/kubernetes-shop.png',animation:'/gallery/kubernetes-shop.svg',nativeFile:'/gallery/kubernetes-shop.excalidraw',
    prompt:['画一个 Kubernetes 网店部署：Ingress、Web 和 API Deployment 及对应 Service 和 Pod、带持久卷的 Redis StatefulSet、ConfigMap、Secret，以及 API 自动扩缩容。','Draw a Kubernetes deployment for a web shop: an ingress, web and API deployments with their services and pods, a Redis StatefulSet with a persistent volume, a ConfigMap, a Secret, and an autoscaler on the API.']},
  {id:'air-quality-platform',group:'systems',mode:'excalidraw',title:['城市空气质量监测平台','Air-quality monitoring platform'],preview:'/gallery/air-quality-platform.png',nativeFile:'/gallery/air-quality-platform.excalidraw',
    prompt:['画一个城市空气质量监测平台的横向白板架构图，宽高比约 3:2，标题在顶部。四列从左到右依次为：01 感知层、02 接入层、03 处理与存储、04 应用层，处理与存储列稍宽。感知层上下放固定监测站和移动终端；接入层从上到下放边缘网关、MQTT 接入、消息队列；处理与存储列中，规则引擎和时序数据库并排，历史归档放在数据库下方；应用层上下放城市大屏和告警通知。两类终端汇入网关，经 MQTT 到消息队列，队列分别供规则引擎和历史归档消费；规则引擎写入时序库，并将超标事件发送给告警通知；大屏查询时序库并接收结果。用带箭头的短折线标明数据方向，尽量沿节点间留白走线，避免穿过图形和文字。四列用淡蓝、淡绿、淡紫、淡米黄区分，节点用白底、简洁线稿图标、统一字号和轻微手绘边框；图标在左，名称和简短说明在右，留白紧凑均衡。','Draw a landscape whiteboard architecture diagram for a city air-quality monitoring platform, about 3:2, with a title at the top. Arrange four columns left to right: 01 Sensing, 02 Ingestion, 03 Processing and storage, 04 Applications. Make the third column slightly wider. Stack a fixed monitoring station and mobile sensors in Sensing. Stack an edge gateway, MQTT ingestion and a message queue in Ingestion. Place a rules engine beside a time-series database in Processing and storage, with historical archive below the database. Stack a city dashboard and alert notifications in Applications. Both sensor types feed the gateway, then MQTT and the queue. Separate consumer groups feed the rules engine and archive. The rules engine writes readings to the database and sends threshold events to alerts. The dashboard queries the database and receives results. Use short elbow arrows through clear gutters, avoiding shapes and text. Shade the columns pale blue, green, purple and warm cream. Use white nodes with simple line icons on the left, names and brief descriptions on the right, consistent typography, subtle hand-drawn borders and compact, balanced spacing.']},
  {id:'ddos-objects',group:'systems',mode:'excalidraw',title:['DDoS · 对象动画','DDoS · Object animation'],preview:'/gallery/ddos-objects.png',animation:'/gallery/ddos-objects.svg',nativeFile:'/gallery/ddos-objects.excalidraw',
    prompt:['画一个简洁的 DDoS 攻击动画：左侧两台攻击主机，右侧一台服务器。红色数据包从主机飞向服务器，服务器随负载轻微缩放。循环播放，不显示连线或轨迹，标签静止。','Draw a simple DDoS animation with two attacking hosts on the left and a server on the right. Red packets fly toward the server, which pulses slightly with load. Loop the animation without visible connectors or tracks; keep labels static.']},
  {id:'mcp-renderer',group:'systems',mode:'excalidraw',title:['V-Excalibur 出图路径','V-Excalibur rendering paths'],
    preview:'/readme/agent-architecture.png',nativeFile:'/downloads/architecture.excalidraw',
    prompt:['画出网页画布和编程助手怎样共用原生渲染器，分别输出可编辑画布和本地文件。','Map web and agent inputs to the shared native renderer, editor and file export.']},
  {id:'triage-flow',group:'systems',mode:'excalidraw',title:['AI 工单分类','AI issue triage'],
    preview:'/readme/mcp-triage.png',nativeFile:'/readme/mcp-triage.excalidraw',
    prompt:['画一张工单分类架构图。浏览器调用本地服务，从 GitHub 或快照读取工单。分类模块通过模型客户端请求外部模型，校验后返回。用虚线标出返回路径。','Map issue triage from a browser through a local service. Load GitHub issues or a snapshot, call an external model via a client, validate its reply and show the return path with a dashed line.']},
  { id: 'rag-search', archived:true, group: 'systems', mode: 'excalidraw', title: ["RAG 离线索引与在线检索", "RAG indexing and retrieval"], preview: "/examples/excalidraw-rag.png",
    prompt: ["画一个 RAG 离线索引和在线检索图", "Draw a RAG offline indexing and online retrieval diagram."] },
  { id: 'aws-serverless', archived:true, group: 'systems', mode: 'excalidraw', title: ["AWS 无服务器订单处理", "AWS serverless order processing"],
    prompt: ["用项目素材库中的 AWS API Gateway、AWS Lambda、AWS DynamoDB、AWS SQS 四种对应的官方服务素材，画一张可编辑的「AWS 无服务器订单处理」架构图。横向白底，主路径为客户端 → API Gateway → Lambda（创建订单） → DynamoDB（订单表）；创建订单 Lambda 同时向 SQS 发送消息，SQS 触发第二个 Lambda（异步履约）。把客户端、API Gateway、创建订单 Lambda、DynamoDB 四个节点在同一水平线上等间距排开，DynamoDB 必须在最右端。把 SQS 和履约 Lambda 放在下一行，分别位于创建订单 Lambda 与 DynamoDB 的正下方。同步箭头用实线，异步箭头用虚线。每个图标下方仅一行服务名，第二行可写职责，保留 AWS 素材原色。成图宽高约 2:1。", "Use the library assets for AWS API Gateway, Lambda, DynamoDB, and SQS to draw an editable AWS serverless order processing architecture. Arrange the main path left to right from client to API Gateway, order-creation Lambda, and DynamoDB. Below it show that the first Lambda sends a message to SQS, which triggers a second Lambda for fulfillment. Keep all four synchronous nodes on one evenly spaced row, with DynamoDB at the right edge. Place SQS and the fulfillment Lambda below the last two nodes. Use solid arrows for the synchronous path and dashed arrows for the async path, concise labels below each icon, and a landscape aspect ratio around 2:1."] },
  { id: 'gcp-analytics', archived:true, group: 'systems', mode: 'excalidraw', title: ["Google Cloud 实时事件分析", "Google Cloud real-time event analytics"],
    prompt: ["用项目素材库中 Google Cloud 的 Cloud Run、Pub/Sub、Dataflow、BigQuery 对应素材，画一张可编辑的「Google Cloud 实时事件分析」架构图。横向主链路：网站或应用 → Cloud Run（事件接收） → Pub/Sub（事件缓冲） → Dataflow（流处理） → BigQuery（实时查询）。主链路下方靠近 Dataflow 放置 Cloud Storage，用一条分支线表示归档原始事件。每个服务用标准产品图案，图标统一光学尺寸，标签统一放在下方；用淡色小标题区分采集、处理、分析，保留白底和足够留白。", "Use the matching Google Cloud assets for Cloud Run, Pub/Sub, Dataflow, and BigQuery to draw editable real-time event analytics. Arrange a horizontal path from a website or app through Cloud Run ingestion, Pub/Sub buffering, Dataflow stream processing, and BigQuery. Put Cloud Storage below Dataflow to show a branch for archiving raw events. Normalize icon sizes and align labels underneath."] },
  { id: 'receipt-system', archived: true, group: 'systems', mode: 'excalidraw', title: ['电子小票系统', 'Digital receipt system'],
    prompt: ['画门店电子小票系统架构图。收银机提交交易，小票服务将小票写入数据库并发布通知任务，通知 Worker 消费队列后给顾客发短信。标出系统边界，并区分同步和异步链路。', 'Draw a digital receipt architecture. A POS submits a transaction, the receipt service stores it and publishes a job, and a worker sends the customer an SMS. Show the system boundary and distinguish synchronous and asynchronous paths.'] },
  { id: 'document-storage', archived: true, group: 'systems', mode: 'excalidraw', title: ['合同归档平台', 'Contract archive'],
    prompt: ['画合同归档平台的系统图。用户从浏览器上传 PDF，API 将原文写入对象存储，将合同元数据写入文档数据库，并向消息队列投递 OCR 任务。标出文件与元数据分别去了哪里。', 'Draw a contract archive system. A browser uploads a PDF, the API stores the file in object storage, writes metadata to a document database, and queues an OCR job. Show where files and metadata go.'] },
  { id: 'folder-tree', group: 'data', mode: 'excalidraw', title: ['项目目录树', 'Project folder tree'], preview: '/gallery/folder-tree.png', nativeFile: '/gallery/folder-tree.excalidraw',
    prompt: ['', ''] },
  { id: 'deployment', archived: true, group: 'systems', mode: 'excalidraw', title: ['系统部署拓扑', 'Deployment topology'],
    prompt: ['绘制一个系统部署拓扑图，包含负载均衡、Web 服务、应用服务、数据库、监控与备份节点。展示请求主路径，并把监控和备份放在相应节点附近。', 'Draw a deployment topology with a load balancer, web servers, application servers, a database, monitoring, and backups. Show the primary request path and place monitoring and backup nodes beside their dependencies.'] },
  { id: 'review-process', group: 'process', mode: 'mermaid', title: ['报销审批流程', 'Expense approval'],
    prompt: ['画一张报销审批流程图。员工提交单据，直属主管审批，财务复核金额和发票。拒绝时退回员工修改，审批通过后打款并归档。标清每个分支。', 'Draw an expense approval flowchart. An employee submits a claim, their manager approves it, and finance verifies the amount and invoices. Rejected claims return for edits. Approved claims are paid and archived.'] },
  { id: 'release-plan', group: 'process', mode: 'mermaid', title: ['产品发布甘特图', 'Release Gantt chart'],
    prompt: ['用甘特图安排一个四周的产品发布。第 1 周确定范围，第 2 周开发和准备文档，第 3 周联调与内测，第 4 周修复、灰度和发布。标出内测及正式上线两个里程碑。', 'Build a four-week release Gantt chart. Week 1 is scoping, week 2 is implementation and docs, week 3 is integration and beta, and week 4 is fixes, gradual rollout, and launch. Mark beta and launch milestones.'] },
  { id: 'login-sequence', group: 'process', mode: 'mermaid', title: ['登录时序图', 'Login sequence'],
    prompt: ['画登录时序图，参与者为用户、浏览器、认证服务和用户库。画出成功登录签发会话，以及密码错误两条分支。', 'Draw a login sequence for a user, browser, authentication service, and user database. Include both successful session issuance and incorrect credentials.'] },
  { id: 'order-state', group: 'process', mode: 'mermaid', title: ['订单状态图', 'Order state diagram'],
    prompt: ['画订单状态图，包含待支付、已支付、已发货、已完成、已取消和退款中。标注触发状态变化的动作，清楚展示可取消和可退款的边界。', 'Draw an order state diagram with pending payment, paid, shipped, completed, cancelled, and refund pending. Label transitions and show when cancellation and refunds are available.'] },
  { id: 'course-journey', group: 'process', mode: 'excalidraw', title: ['在线课程用户旅程', 'Online course journey'], preview: '/gallery/course-journey.png', nativeFile: '/gallery/course-journey.excalidraw',
    prompt: ['', ''] },
  { id: 'git-branches', group: 'process', mode: 'mermaid', title: ['Git 功能开发与紧急修复', 'Git feature and hotfix'],
    prompt: ['用 Mermaid gitGraph 画一段发布历史。主分支发出 v1.0；feature 分支包含实现与测试两次提交，期间 main 分出 hotfix 并合并，标记 v1.0.1；最后把 feature 合并回主分支，标记 v1.1。明确区分分支名、合并点和版本标签。', 'Use Mermaid gitGraph to draw a release history. Tag main v1.0. Create a feature branch with implementation and test commits. While that work is in progress, branch a hotfix off main and merge it into v1.0.1. Finally merge the feature and tag v1.1. Distinguish branch names, merge points, and version tags.'] },
  { id: 'library-er', group: 'data', mode: 'mermaid', title: ['图书借阅数据关系', 'Library lending ER diagram'],
    prompt: ['画图书借阅系统的 ER 图。书目与馆藏副本一对多，每个馆藏副本归属一条书目。读者借出馆藏副本形成借阅记录，读者针对书目发起预约。实体需要主键，借阅和预约保留读者及对应馆藏或书目的外键；标注一对多关系，并区分应还日期和实际归还日期。', 'Draw an ER diagram for a library. Separate a bibliographic title from its physical copies. A reader borrows a copy through a loan record and reserves a title through a reservation. Include primary and foreign keys, mark cardinalities, and distinguish due date from return date.'] },
  { id: 'pricing', group: 'interface', mode: 'excalidraw', title: ['三栏定价组件', 'Three-tier pricing'],
    prompt: ['画一张 SaaS 定价组件线框图，三栏从左到右是 Basic（$19/月）、Pro（$49/月）和 Premium（$99/月）。每栏分别列出项目数、存储空间和支持方式，按钮对齐到同一基线。用浅紫底和上沿的 Recommended 标签强调 Pro，左右两栏保留白底和细边。', 'Draw a SaaS pricing wireframe with Basic ($19/mo), Pro ($49/mo), and Premium ($99/mo). List project limits, storage, and support in each column and align the action buttons. Emphasize Pro with a pale purple fill and a Recommended label; use white backgrounds and light outlines on the other two.'] },
  { id: 'upload-widget', group: 'interface', mode: 'excalidraw', title: ['文件上传组件', 'Upload component'],
    preview: '/templates/cases/upload-widget.png',
    prompt: ['画一个文件上传组件的三种状态：待上传、上传中、失败重试。', 'Draw an upload component in three states: ready, uploading, and failed with retry.'] },
  { id: 'terminal', group: 'interface', mode: 'excalidraw', title: ['终端窗口', 'Terminal window'],
    prompt: ['画一个深色终端窗口。顶栏左侧放红黄绿三个窗口控件，标题 Terminal 居中。正文分两段：npm install 及安装结果，npm run dev 及本地服务地址。命令为浅色，普通输出为灰蓝，成功状态用绿色。末行保留输入光标。', 'Draw a dark terminal window with three red, yellow, and green controls, and a centered Terminal title. Include npm install and its output, followed by npm run dev and a localhost URL. Use light command text, gray-blue output, and green success text. Leave a cursor on the final line.'] },
  { id: 'auth-wireframes', archived: true, group: 'interface', mode: 'excalidraw', title: ['登录与注册线框', 'Sign-in and sign-up wireframes'],
    prompt: ['画并排的登录和注册线框图，两个面板同宽，标题和表单标签对齐。登录包含邮箱、密码、记住我、忘记密码和登录按钮。注册包含用户名、邮箱、密码、确认密码、服务条款复选框和注册按钮。用统一的输入框样式，以蓝色和绿色区分主要操作。', 'Draw matching sign-in and sign-up wireframes side by side. Sign-in contains email, password, remember me, password reset, and a submit button. Sign-up contains username, email, password, confirmation, a terms checkbox, and submit. Align labels and fields, and distinguish the primary actions with blue and green.'] },
  { id: 'mobile-wireframe', archived: true, group: 'interface', mode: 'excalidraw', title: ['移动端注册线框', 'Mobile sign-up wireframe'],
    prompt: ['画移动端注册流程的三屏线框图：输入邮箱、输入验证码、设置用户名和密码。每屏保留返回入口和主要按钮，突出验证码的错误状态。', 'Draw three mobile sign-up wireframes: email, verification code, and username/password. Keep a back action and primary button on each screen and show the verification error state.'] },
  { id: 'binary-search', group: 'data', mode: 'excalidraw', title: ['二分查找步骤图', 'Binary search walkthrough'],
    prompt: ['用三行数组示意二分查找。数组是 [2, 5, 8, 12, 16, 23, 38]，找 16。标出每一轮的搜索范围、中点和被排除的区间。', 'Illustrate binary search on [2, 5, 8, 12, 16, 23, 38] to find 16. Use three array rows and mark the active range, midpoint, and discarded ranges.'] },
  { id: 'file-picker', group: 'interface', mode: 'excalidraw', title: ['文件选择器', 'File picker'],
    prompt: ['画一个桌面文件选择窗口。上方是当前位置和搜索框，左侧是文件夹树，右侧用列表展示文件名、修改日期和大小。底部放文件名输入框、类型筛选、取消和打开按钮。', 'Draw a desktop file picker with a path bar and search at the top, a folder tree on the left, and a file list with names, dates, and sizes on the right. Add a filename field, file type filter, Cancel, and Open at the bottom.'] },
  { id: 'periodic-table', group: 'knowledge', mode: 'excalidraw', title: ["元素周期表", "Periodic table"],
    prompt: ["使用素材库的「元素周期表」完整模板生成一张原生可编辑的元素周期表。保留模板的分组颜色、图例、主表以及下方分开的镧系和锕系。使用完整素材，保持原有布局，白底。", "Use the complete editable Periodic Table asset from the library. Preserve its group colors, legend, main grid, and separate lanthanide and actinide rows on a white background."] },
  { id: 'cnn', group: 'knowledge', mode: 'excalidraw', title: ['深度学习网络模型', 'Deep learning network'], preview: '/gallery/cnn.png', nativeFile: '/gallery/cnn.excalidraw',
    prompt: ['帮我画一个深度学习网络模型图', 'Draw a deep learning network model.'] },
  { id: 'floor-plan', group: 'knowledge', mode: 'excalidraw', title: ['小户型平面图', 'Apartment floor plan'],
    prompt: ['画一个小户型的俯视平面图，包含玄关、开放式厨房、客厅、卧室和卫生间。用墙线和门的开启方向说明动线，添加合适的家具图案。', 'Draw a small apartment floor plan with an entry, open kitchen, living room, bedroom, and bathroom. Use walls and door swings to show circulation and place suitable furniture symbols.'] },
  { id: 'database-comparison', group: 'data', mode: 'excalidraw', title: ['两类数据库的取舍', 'Choosing a database'],
    prompt: ['用并排的图对比关系型数据库和文档数据库，展示数据结构、常用查询、适用场景，以及什么时候该选择哪一种。', 'Compare relational and document databases side by side. Show their data structures, common queries, use cases, and when to choose each.'] },
  { id: 'tcp-handshake', group: 'knowledge', mode: 'excalidraw', title: ['TCP 建连与关闭', 'TCP connection lifecycle'],
    prompt: ['画 TCP 客户端和服务器的 UML 时序图。按从上到下的时间轴展示 SYN、SYN+ACK、ACK 三次握手，接一段数据传输，然后展示主动方 FIN、对端 ACK、对端 FIN、主动方 ACK。标注报文方向、连接状态和主动方进入 TIME_WAIT 的位置。', 'Draw a UML sequence diagram for a TCP client and server. Show SYN, SYN+ACK, and ACK, a data exchange, and then FIN, ACK, FIN, ACK. Label packet directions and indicate where the active closer enters TIME_WAIT.'] },
  { id: 'debugging-penguin', group: 'creative', mode: 'excalidraw', title: ["捉 Bug 的企鹅", "The bug-catching penguin"],
    preview: '/readme/penguin-bug-hunt.png', nativeFile: '/showcase/penguin.excalidraw',
    prompt: ['画一只正在捉 Bug 的企鹅。', 'Draw a penguin catching a bug.'] },
  { id: 'sponge-character', group: 'creative', mode: 'excalidraw', title: ['海绵宝宝', 'SpongeBob'],
    preview: '/templates/cases/sponge-character.png',
    prompt: ['画一个海绵宝宝。', 'Draw SpongeBob.'] },
];

export const drawingTemplates: DrawingTemplate[] = definitions.map(template => ({
  ...template,
  preview: template.preview ?? `/templates/cases/${template.id}.webp`,
}));

// MCP samples still need their bundled editable sources, but are not workbench templates.
export const workbenchTemplates = drawingTemplates.filter(template => !template.archived && !template.mcpOnly);
