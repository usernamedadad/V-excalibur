// Selected native geometry from the Excalidraw community catalogue.
const seedVersion = 17;
const keepAll = names => names.map((_, index) => index);

function pack(id, name, source, kind, names, options = {}) {
  return { id, name, source, kind, names, keep: keepAll(names), seedVersion, ...options };
}

function cloudPack(id, name, source, prefix, rows, options = {}) {
  const names = rows.map(([service]) => service.startsWith(prefix + ' ') ? service : prefix + ' ' + service);
  return pack(id, name, source, 'brand', names, { captions: 'external', rows, ...options });
}

const azureServices = [
  ['Key Vault', '密钥保管库'], ['Application Insights', '应用洞察'], ['Azure DevOps', '开发运维平台'],
  ['Network Interface', '网络接口'], ['Public IP Address', '公网 IP 地址'], ['Disk', '托管磁盘'],
  ['Azure logo', '微软云标志'], ['Subscription', '订阅'], ['Resource Group', '资源组'],
  ['Blob Storage', 'Blob 存储'], ['Network Security Group', '网络安全组'], ['Virtual Network', '虚拟网络'],
  ['Active Directory', '目录服务'], ['PS Runbook', 'PowerShell 运行手册'], ['App Service', '应用服务'],
  ['Service Bus Namespace', '服务总线命名空间'], ['Virtual Machine', '虚拟机'], ['SQL Database', 'SQL 数据库'], ['Data Lake', '数据湖'],
];
const azureNetwork = [
  ['Virtual Network Gateway', '虚拟网络网关', 'Virtual Gateways'], ['Local Network Gateway', '本地网络网关', 'Local Gateways'],
  ['Connection', '连接', 'Connections'], ['Firewall', '防火墙', 'Firewalls'], ['Firewall Policy', '防火墙策略', 'Firewall Policies'],
  ['Firewall Manager', '防火墙管理器'], ['IP Group', 'IP 组', 'IP Groups'], ['NAT Gateway', 'NAT 网关', 'NAT Gateways'],
  ['Application Gateway', '应用程序网关', 'App Gateways'], ['Traffic Manager Profile', '流量管理器配置文件', 'Traffic Manager Profiles'],
  ['DNS Zone', 'DNS 区域', 'DNS ZOnes'], ['Bastion', '堡垒机', 'Bastions'], ['Virtual WAN', '虚拟 WAN', 'Virtual WANS'],
  ['Private Link', '专用链接'], ['Web Application Firewall', 'Web 应用防火墙', 'Web Application Firewall WAF'],
  ['Private DNS', '专用 DNS', 'Private DNS Zones'], ['Service Endpoint Policy', '服务终结点策略', 'Service Plan Endpoint Policies'],
  ['DDoS Protection Plan', 'DDoS 防护计划', 'DDos Protection Plans'], ['Application Security Group', '应用程序安全组', 'App Security Groups'],
  ['Route Table', '路由表', 'Route Tables'], ['Public IP Prefix', '公共 IP 前缀', 'Public IP Prefixes'],
  ['Public IP Address', '公网 IP 地址'], ['Network Interface', '网络接口'], ['Network Security Group', '网络安全组'],
  ['Network Watcher', '网络观察程序'], ['Front Door', 'Front Door'], ['Load Balancer', '负载均衡器', 'Load Balancers'],
  ['Azure Synapse Analytics', '分析服务'], ['Virtual Network', '虚拟网络'],
];
const azureCompute = [
  ['Container Apps', '容器应用'], ['Host Groups', '主机组'], ['Availability Sets', '可用性集'],
  ['Kubernetes Service', 'AKS', 'Kubernetes Services'], ['Batch Accounts', '批处理帐户'],
  ['Container Instances', '容器实例'], ['Function App', '函数应用'], ['Virtual Machine Scale Sets', '虚拟机规模集'],
];
const azureStorage = [
  ['Storage Explorer', '存储资源管理器'], ['Data Share', '数据共享', 'Data Shares'], ['NetApp Files', 'NetApp 文件'],
  ['Data Box', '数据箱'], ['Data Box Gateway', '数据箱网关'], ['Stack Edge', '边缘设备'],
  ['Recovery Services Vault', '恢复服务保管库'], ['Storage Account', '存储帐户', 'Storage Accounts'],
];
const kubernetes = [
  'RoleBinding', 'User', 'ServiceAccount', 'Volume', 'PersistentVolume', 'PersistentVolumeClaim',
  'Namespace', 'Job', 'CronJob', 'CustomResourceDefinition', 'ClusterRoleBinding', 'Secret',
  'Service', 'Ingress', 'HorizontalPodAutoscaler', 'ConfigMap', 'Deployment', 'ReplicaSet', 'Pod',
];
const k8sAliases = ['角色绑定', '用户', '服务账号', '卷', '持久卷', '持久卷声明', '命名空间', '任务', '定时任务',
  '自定义资源定义', '集群角色绑定', '密钥', '服务', '入口', '水平自动伸缩', '配置映射', '部署', '副本集', '容器组'];
const logic = ['与非门', '与门', '或非门', '或门', '同或门', '异或门', '非门'];
const gateCodes = ['NAND', 'AND', 'NOR', 'OR', 'XNOR', 'XOR', 'NOT'];
const circuit = ['极性电容（实心极板）', 'PMOS 晶体管', 'NMOS 晶体管', '极性电容（曲板）', '通用无源器件', '电位器（曲板）',
  '单刀双掷开关', '信号接地', '电池', 'Vdd 电源端', '接地', '交流电压源', '通用电源', '单刀单掷开关',
  '电阻', '电位器', '发光二极管', '二极管', '电感', '通用放大器', '运算放大器', '非极性电容', '电流源', '直流电压源'];
const bpmn = ['任务', '连接线', '箭头一', '箭头二', '开始事件', '结束事件', '终止结束事件', '抛出中间事件',
  '消息开始事件', '捕获消息中间事件', '抛出消息中间事件', '消息结束事件', '定时开始事件', '捕获定时中间事件',
  '条件开始事件', '捕获条件中间事件', '信号开始事件', '捕获信号中间事件', '抛出信号中间事件', '信号结束事件',
  '捕获链接中间事件', '抛出链接中间事件', '抛出升级中间事件', '升级结束事件', '抛出补偿中间事件', '补偿结束事件',
  '错误结束事件', '并行网关', '排他网关', '包容网关', '复杂网关', '事件网关', '数据对象引用', '数据存储引用'];
const bpmnEnglish = ['task', 'line', 'arrow', 'arrow', 'start event', 'end event', 'terminate end event', 'intermediate throw event',
  'message start event', 'message intermediate catch event', 'message intermediate throw event', 'message end event',
  'timer start event', 'timer intermediate catch event', 'conditional start event', 'conditional intermediate catch event',
  'signal start event', 'signal intermediate catch event', 'signal intermediate throw event', 'signal end event',
  'link intermediate catch event', 'link intermediate throw event', 'escalation intermediate throw event', 'escalation end event',
  'compensation intermediate throw event', 'compensation end event', 'error end event', 'parallel gateway', 'exclusive gateway',
  'inclusive gateway', 'complex gateway', 'event based gateway', 'data object reference', 'data store reference'];
const dataFlow = ['处理过程', '带编号的处理过程', '数据存储', '外部实体'];
const dataFlowEnglish = ['process', 'numbered process', 'data store', 'external entity'];
const queues = ['消息', '通道', '主题', '订阅者', '消息队列', '队列管理器'];
const office = ['包裹', '邮件', '信件', '彩色笔', '铅笔', '显示器', '麦克风', '带麦克风的耳机', '耳机',
  'U 盘', '光盘', '印章', '文件夹', '回形针', '橡皮', '光盘', '文件夹'];

export const systemPacks = [
  cloudPack('azure-services', 'Azure 云服务', 'youritjang/azure-cloud-services.excalidrawlib', 'Azure', azureServices),
  cloudPack('azure-network', 'Azure 网络', '7demonsrising/azure-network.excalidrawlib', 'Azure', azureNetwork,
    { keep: keepAll(azureNetwork).filter(index => ![21, 22, 23, 28].includes(index)) }),
  cloudPack('azure-compute', 'Azure 计算', '7demonsrising/azure-compute.excalidrawlib', 'Azure', azureCompute,
    { sourceIndices: [0, 5, 8, 9, 11, 12, 14, 15] }),
  cloudPack('azure-storage', 'Azure 存储', '7demonsrising/azure-storage.excalidrawlib', 'Azure', azureStorage,
    { sourceIndices: [0, 3, 4, 5, 6, 7, 11, 12] }),
  pack('k8s-resources', 'Kubernetes 资源', 'lowess/kubernetes-icons-set.excalidrawlib', 'brand',
    kubernetes.map(resource => 'Kubernetes ' + resource), { captions: 'external' }),
  pack('logic-gates', '逻辑门', 'aarondiel/logic-gates.excalidrawlib', 'notation', logic),
  pack('circuit-components', '电路元件', 'mppowell/circuit-components.excalidrawlib', 'notation', circuit,
    { keep: [0, 1, 2, 6, 8, 9, 13, 15, 16, 17, 20, 21, 22, 23] }),
  pack('bpmn-notation', 'BPMN 流程符号', 'fraoustin/bpmn.excalidrawlib', 'notation',
    bpmn.map(name => 'BPMN ' + name), { keep: keepAll(bpmn).filter(index => ![1, 2, 3].includes(index)) }),
  pack('dfd-notation', '数据流图符号', 'wmartzh/data-flow.excalidrawlib', 'notation', dataFlow.map(name => 'DFD ' + name),
    { templateIndices: [1] }),
  pack('messaging-parts', '消息系统组件', 'coexist/mq.excalidrawlib', 'component', queues,
    { keep: [1, 2, 3, 4, 5], captions: 'external' }),
  pack('office-objects', '办公物件', 'm47812/office-items.excalidrawlib', 'object', office,
    { keep: [0, 3, 4, 7, 8, 9, 10, 11, 13, 14], captions: 'external' }),
];

const english = {
  'circuit-components': {
    0: 'polarized capacitor', 1: 'PMOS', 2: 'NMOS', 6: 'SPDT switch', 8: 'battery', 9: 'Vdd', 13: 'SPST switch',
    15: 'potentiometer', 16: 'LED', 17: 'diode', 20: 'op amp', 21: 'capacitor', 22: 'current source', 23: 'DC voltage source',
  },
  'messaging-parts': ['message', 'message channel', 'message topic', 'message subscriber', 'message queue', 'queue manager'],
  'office-objects': ['parcel', 'mail', 'letter', 'color pen', 'pencil', 'screen', 'microphone', 'headset with mic', 'headphones',
    'USB flash drive', 'compact disc', 'stamp', 'folder', 'paper clip', 'eraser', 'disc', 'folder'],
};

function identity(pack, index) {
  const name = pack.names[index];
  const azure = pack.rows?.[index];
  if (azure) {
    const [service, chinese, sourceLabel = service] = azure;
    const aliases = ['Azure ' + chinese, '微软云' + chinese];
    if (service === 'Kubernetes Service') aliases.push('AKS', 'Azure AKS');
    if (service === 'Active Directory') aliases.push('Azure AD', 'Azure Active Directory');
    if (service === 'Application Gateway') aliases.push('Azure App Gateway');
    if (service === 'Web Application Firewall') aliases.push('Azure WAF');
    return { aliases, captionNames: [sourceLabel, ...(index === 8 && pack.id === 'azure-network' ? ['Application Gateways'] : [])],
      appearance: '该 Azure 服务或资源的专用图标。' };
  }
  if (pack.id === 'k8s-resources') return {
    aliases: ['K8s ' + kubernetes[index], 'Kubernetes ' + k8sAliases[index]],
    captionNames: [kubernetes[index]],
    appearance: 'Kubernetes 资源标记，保留图标内部的资源缩写。',
  };
  if (pack.id === 'logic-gates') return { aliases: [gateCodes[index] + ' gate', gateCodes[index] + ' 门', '逻辑' + name] };
  if (pack.id === 'bpmn-notation') return {
    aliases: ['BPMN ' + bpmnEnglish[index], 'BPMN ' + bpmn[index].replace('网关', '分支')],
    ...(index === 0 ? { exampleText: ['step1'] } : {}),
  };
  if (pack.id === 'dfd-notation') return {
    aliases: ['DFD ' + dataFlowEnglish[index], '数据流图' + dataFlow[index]],
    ...(index !== 1 ? { exampleText: ['process', 'Store', 'D1', 'External Entity'] } : {}),
  };
  const term = english[pack.id]?.[index];
  return { aliases: term ? [term] : [], captionNames: term ? [term] : [] };
}

export const systemDefinitions = Object.fromEntries(systemPacks.flatMap(pack =>
  pack.names.map((name, index) => {
    const terms = identity(pack, index);
    return [`lib-${pack.id}-${index}`, {
      family: `${pack.id}-${index}`,
      ...terms,
      ...(pack.templateIndices?.includes(index) ? { template: true } : {}),
      ...(pack.kind === 'notation' ? { appearance: `${pack.name}中的「${name}」符号，保留符号内部标记。` } : {}),
    }];
  })
));
