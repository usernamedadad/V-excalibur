// Native community material for deployment diagrams. Preserve source indices in each selection.
const seedVersion = 18;

function pack(id, name, source, kind, rows) {
  return {
    id, name, source, kind, seedVersion, captions:'external',
    sourceIndices: rows.map(([index])=>index),
    names: rows.map(([,name])=>name),
    keep: rows.map((_,index)=>index),
    rows,
  };
}

const vmwareSource = 'odraghi/vmware-architecture-design.excalidrawlib';
const vmware = pack('vmware-platform', 'VMware 架构', vmwareSource, 'brand', [
  [0,'VMware Carbon Black Cloud',['Carbon Black Cloud'],'CarbonBlack Cloud'],
  [5,'VMware NSX Service Router',['NSX Tier SR','NSX SR'],'Tier #-sr',['Tier #-sr']],
  [6,'VMware NSX Distributed Router',['NSX Tier DR','NSX DR'],'Tier #-dr',['Tier #-dr']],
  [28,'VMware vApp',['vApp']],
  [33,'VMware Tanzu',['Tanzu']],
  [35,'VMware Aria Automation',['vRA','vRealize Automation'],'vRA Aria Automation'],
  [36,'VMware Aria Automation Orchestrator',['vRO','vRealize Orchestrator'],'vRO Orchetrator'],
  [37,'VMware Aria Operations for Networks',['Network Insight','vRealize Network Insight'],'Network Insight'],
  [38,'VMware Aria Operations for Logs',['Log Insight','vRealize Log Insight'],'LogInsight'],
  [39,'VMware NSX ALB Service Engine',['NSX-ALB Service Engine'],'Service Engine',['.129']],
  [40,'VMware NSX ALB Controller',['NSX-ALB Controller'],'nsx-alb',['.13']],
  [41,'VMware NSX Manager',['NSX Manager'],'nsx',['.12']],
  [42,'VMware vCenter',['vCenter','vCenter Server'],'vcenter',['.11']],
  [43,'VMware Cloud Director',['Cloud Director'],'Cloud Director',['.10']],
  [44,'VMware ESXi',['ESXi','VMware vSphere ESXi']],
  [47,'VMware NSX Edge',['NSX Edge','NSX Edge 节点'],'Edge-v'],
]);

const virtualMachine = pack('virtual-machine', '通用虚拟机', 'novakkkarel/nsx-t-vmware.excalidrawlib', 'reference', [
  [8,'虚拟机',['virtual machine','virtual machines','VM','VMs','guest VM','虚拟机实例']],
]);
const virtualization = pack('virtualization', '计算基础设施', vmwareSource, 'reference', [
  [21,'计算集群',['compute cluster','计算节点集群'],'Cluster'],
  [22,'宿主机',['host machine','hypervisor host','host server','虚拟化宿主机'],'Host'],
  [24,'裸金属服务器',['bare metal server','baremetal'],'Baremetal'],
]);
const rack = pack('rack-hardware', '机架与服务器', 'jgodoy/racks-and-servers-components.excalidrawlib', 'reference', [
  [0,'8U 机架',['8U rack'],'01'],
  [1,'16U 机架',['16U rack'],'01'],
  [2,'4U 服务器',['4U server'],'4U'],
  [3,'2U 服务器',['2U server'],'2U'],
  [4,'1U 服务器',['1U server'],'1U'],
]);
const oci = pack('oracle-cloud', 'Oracle Cloud Infrastructure', 'martinberger-ch/oracle-cloud-infrastructure-icons.excalidrawlib', 'brand', [
  [0,'OCI Alarms',['OCI 告警']],
  [1,'OCI Compartments',['OCI 区间']],
  [2,'OCI VCN Flow Logs',['OCI 流日志']],
  [3,'OCI Events',['OCI 事件']],
  [4,'OCI Monitoring',['OCI 监控']],
  [5,'OCI Auditing',['OCI 审计']],
  [6,'OCI Encryption',['OCI 加密']],
  [7,'OCI Virtual Machine',['OCI 虚拟机']],
  [10,'OCI Network Security Group',['OCI NSG','OCI 网络安全组'],'NSG'],
  [11,'OCI Customer Premises Equipment',['OCI CPE']],
  [12,'OCI Load Balancer',['OCI 负载均衡器']],
  [13,'OCI Local Peering Gateway',['OCI LPG','OCI 本地对等网关']],
  [14,'OCI Service Gateway',['OCI 服务网关']],
  [15,'OCI NAT Gateway',['OCI NAT 网关']],
  [16,'OCI Internet Gateway',['OCI Internet 网关']],
  [17,'OCI Dynamic Routing Gateway',['OCI DRG','OCI 动态路由网关'],'DRG'],
  [19,'OCI Virtual Cloud Network',['OCI VCN','OCI 虚拟云网络'],'VCN (Region Identifier)',['VCN\n(Region Identifier)']],
  [21,'OCI Security List',['OCI 安全列表'],'Security Lists'],
  [22,'OCI Bastion',['OCI 堡垒机']],
  [23,'OCI Cloud Guard',['OCI 云防护']],
  [24,'OCI Vault',['OCI 保管库']],
  [25,'OCI Maximum Security Zone',['OCI 最大安全区']],
  [26,'OCI Web Application Firewall',['OCI WAF','OCI Web 应用防火墙'],'WAF'],
  [27,'OCI Vulnerability Scanning',['OCI 漏洞扫描']],
  [28,'OCI Object Storage',['OCI 对象存储']],
  [29,'OCI File Storage',['OCI 文件存储']],
  [30,'OCI Block Storage',['OCI 块存储']],
  [32,'OCI Autonomous Database',['Oracle Autonomous Database','OCI 自治数据库'],'Oracle Autonomous Database'],
  [33,'OCI Base Database',['Oracle Base Database','OCI 基础数据库'],'Oracle Base Database'],
]);

export const infrastructurePacks = [virtualMachine, virtualization, rack, vmware, oci];
export const infrastructureDefinitions = Object.fromEntries(infrastructurePacks.flatMap(pack =>
  pack.rows.map(([,name,aliases,caption,examples],index)=>[`lib-${pack.id}-${index}`,{
    family:`${pack.id}-${index}`, aliases,
    ...(caption?{captionNames:[caption]}:{}),
    ...(examples?{exampleText:examples}:{}),
    appearance:pack.kind==='brand'?`${name} 的专用图标，保留图内识别标记。`:`可编辑的${name}图案，可用于通用部署图。`,
  }]),
));
