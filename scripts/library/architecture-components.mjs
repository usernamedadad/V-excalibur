// The complete Anna Pastushko collection. Scope follows the depicted object,
// independently of whether its caption uses a product or a generic name.
const rows = [
 ['Slack',['Slack','团队聊天软件'],'Slack 彩色产品标志；表示 Slack，不表示任意团队或通信通道。'],
 ['Docker',['Docker','Docker容器'],'Docker 鲸鱼与集装箱标志；表示 Docker 容器技术，不表示任意服务器。'],
 ['GitHub',['GitHub','代码托管平台'],'GitHub Octocat 标志；表示 GitHub 代码托管，不表示任意数据库。'],
 ['VPC',['VPC','虚拟私有云','virtual private cloud'],'浅绿色区域与 VPC 标签，用于虚拟私有云范围。'],
 ['Private subnet',['私有子网','private subnet'],'浅蓝色区域与 Private subnet 标签，用于私有子网范围。'],
 ['Public subnet',['公有子网','公共子网','public subnet'],'浅绿色区域与 Public subnet 标签，用于公有子网范围。'],
 ['User',['用户','人物','人员','员工','读者','访客','user','person','employee','visitor'],'单个人物的头部与半身轮廓；表示人，不表示任意“用户服务”软件模块。'],
 ['Users',['用户组','多人','人群','团队','员工团队','users','people','team'],'多个人物组成的人群；表示多人或团队，不表示第三方应用本身。'],
 ['Smartphone',['手机','智能手机','移动端','移动 App','smartphone','mobile','iOS','Android'],'带屏幕、应用窗口和 Home 键的竖向智能手机；已移除源图外部 Device 名称，不是任意设备。'],
 ['Server',['服务器','服务器机箱','主机部署','server','server hardware','server rack'],'正面立式服务器机箱、通风格栅与接口；表示服务器硬件或部署主机，不表示 LLM 生成、逻辑业务服务或模型本身。'],
 ['Email',['邮件','电子邮件','邮箱','信封','email','e-mail','envelope'],'闭合信封轮廓；表示邮件或电子邮件，不表示第三方应用或消息队列。'],
];
export const architectureComponentDefinitions = Object.fromEntries(rows.map(([name,aliases,appearance],index)=>[
 `lib-architecture-${index}`,{name,aliases,depictionTerms:aliases,appearance,
  ...(index>=6?{tintable:true}:{}),
 },
]));
