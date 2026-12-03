// Append only: catalogue item indices are persistent IDs.
export const topologyPacks = [
  {
    id:'k8s-topology', name:'Kubernetes 集群与资源', kind:'brand', seedVersion:19,
    source:'boemska-nik/kubernetes-icons.excalidrawlib',
    rows:[
      [9,'DaemonSet','每节点工作负载','ds'],
      [11,'StatefulSet','有状态工作负载','sts'],
      [31,'StorageClass','存储类','sc'],
      [33,'ResourceQuota','资源配额','quota'],
      [35,'LimitRange','资源限制范围','limits'],
      [39,'NetworkPolicy','网络策略','netpol'],
      [45,'PodDisruptionBudget','Pod 中断预算','pdb'],
      [51,'Group','用户组',''],
      [53,'Role','角色',''],
      [55,'ClusterRole','集群角色',''],
      [62,'kubelet','节点代理',''],
      [63,'API Server','API 服务器','kube-apiserver'],
      [64,'Controller Manager','控制器管理器','kube-controller-manager'],
      [65,'Scheduler','调度器','kube-scheduler'],
      [66,'kube-proxy','节点网络代理',''],
      [67,'Cloud Controller Manager','云控制器管理器','cloud-controller-manager'],
      [68,'Control Plane Node','控制平面节点',''],
      [71,'Node','工作节点','worker node'],
      [73,'etcd','集群状态存储',''],
    ],
  },
  {
    id:'vmware-network-details',name:'VMware 网络细节',kind:'reference',seedVersion:19,captions:'external',
    source:'odraghi/vmware-architecture-design.excalidrawlib',
    rows:[
      [45,'VLAN Trunk','VLAN 中继链路','Trunk'],
      [2,'VMware NSX Edge 节点接口示例','VMware NSX Edge 接口拓扑示例','VMware NSX Edge node interfaces example'],
    ],
  },
].map(pack=>{
  const names=pack.rows.map(([,name])=>pack.id==='k8s-topology'?'Kubernetes '+name:name);
  return {...pack,names,sourceIndices:pack.rows.map(([index])=>index),keep:names.map((_,index)=>index)};
});

const topologyDefinitions = topologyPacks.flatMap(pack=>pack.rows.map(([,name,zh,short],index)=>{
  const kubernetes=pack.id==='k8s-topology';
  const aliases=kubernetes?['K8s '+name,'Kubernetes '+zh,...(short?['K8s '+short]:[])]:index===0
    ?[zh,'Trunk 链路','VLAN Trunk 链路','VLAN Trunk Link','802.1Q Trunk']:[zh,short];
  return [`lib-${pack.id}-${index}`,{
    family:`${pack.id}-${index}`,
    aliases,
    ...(kubernetes?{appearance:`Kubernetes ${name}（${zh}）的资源或组件图标，保留图内缩写。`}:{}),
    ...(!kubernetes&&index===0?{captionNames:['Trunk'],appearance:'VLAN Trunk 中继链路的标记，表示承载多个 VLAN 的链路。'}:{}),
    ...(!kubernetes&&index===1?{template:true,captionNames:['Edge Node NSX'],appearance:'带 eth0、eth1、eth2、管理接口和 Tier 路由器的可编辑 NSX Edge 示例，适用于明确请求此示例的绘图。'}:{}),
  }];
}));

export const topologyMaterialDefinitions = Object.fromEntries(topologyDefinitions);
