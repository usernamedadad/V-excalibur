import {expansionPacks,expansionDefinitions} from './expansion.mjs';
import {classicBrandPacks,classicBrandDefinitions} from './classic-brands.mjs';
import {microsoft365Pack,microsoft365Definitions} from './microsoft365.mjs';
import {architectureReferencePacks,architectureReferenceDefinitions} from './architecture-references.mjs';
import {systemDesignPack,systemDesignDefinitions} from './system-design.mjs';
import {architectureComponentDefinitions} from './architecture-components.mjs';
import {drwnioPacks,drwnioDefinitions} from './drwnio.mjs';
import {reviewedAdditionPacks,reviewedAdditionDefinitions} from './reviewed-additions.mjs';
import {discoveryPacks,discoveryDefinitions} from './discovery-expansion.mjs';
import {systemPacks,systemDefinitions} from './system-catalogues.mjs';
import {infrastructurePacks,infrastructureDefinitions} from './infrastructure-catalogues.mjs';
import {topologyPacks,topologyMaterialDefinitions} from './topology-catalogues.mjs';
import {specialtyPacks,specialtyDefinitions} from './specialty-catalogues.mjs';
import {systemSymbolDefinitions} from './system-symbols.mjs';
// Reviewed for recognisability, reuse value and meaningful stylistic differences.
export const communityPacks = [
 {id:'software-logos',source:'drwnio/drwnio.excalidrawlib',names:['Archive box','Database cylinder','Docker','JSON document','Kubernetes','Redis','Nginx','RabbitMQ','Microchip','Reverse proxy','Network load balancer','Code brackets','PostgreSQL','GitHub','Rack server','Python','Browser window','DNS'],keep:[1,3,5,6,7,10,12,13,15,17],authors:[{name:'drwnio.polyrand.net',url:'https://drwnio.polyrand.net/'}]},
 {id:'technology-logos',source:'maeddes/technology-logos.excalidrawlib',names:['Kubernetes','Unverified mascot','Docker','Git','Unverified platform mark','Terraform','Spring','Quarkus','Micronaut','Knative','Camunda','Azure','Kafka','Kotlin','OpenStack','Paketo','Neo4j','Redis'],keep:[0,2,3,5,6,7,8,9,10,11,12,13,14,15,16,17],authors:[{name:'Matthias Haeussler',url:'https://twitter.com/maeddes'}]},
 {id:'data-science-logos',source:'farisology/data-science.excalidrawlib',names:['pandas','Apache Airflow','scikit-learn','TensorFlow','Keras','Jupyter','NumPy'],keep:[0,1,2,3,4,5,6],authors:[{name:'Fares Hasan',url:'https://github.com/farisology'},{name:'Sarhan Samat',url:'https://github.com/SarhanAS'}]},
 {id:'it-tools-logos',source:'mguidoti/it-tools-logos.excalidrawlib',names:['Steampipe','Obsidian','Terragrunt','Great Expectations','Atlantis'],keep:[0,1,2,3,4],authors:[{name:'Marcus Guidoti',url:'https://github.com/mguidoti'}]},
 ...expansionPacks,
 ...classicBrandPacks,
 microsoft365Pack,
 ...architectureReferencePacks,
 systemDesignPack,
 ...drwnioPacks,
 ...reviewedAdditionPacks,
 ...discoveryPacks,
 ...systemPacks,
 ...infrastructurePacks,
 ...topologyPacks,
 ...specialtyPacks,
].filter(pack=>!['aws','aws-serverless','azure','kubernetes'].includes(pack.id));
export const retiredRanges = {
 aws:[0,3],
 logos:[1,5],
 it:[1,2,3,4,5,12,13,14,15,16,18,19,22,...Array.from({length:22},(_,i)=>i+26)],
 'developer-icons':[...Array.from({length:40},(_,i)=>i).filter(i=>![1,3,4,5,6,7,9,11,12,13,14,15,16,17,18].includes(i)),43,47,60,61],
 'generic-illustrations':Array.from({length:7},(_,i)=>i),
 network:[1,2,9],
 'data-sources':[1,4],
 'more-logos':[1,6],
 azure:[6],
 'microsoft-apps':[1,2,3,4,5,6],
 wireframe:Array.from({length:69},(_,i)=>i),
 'software-logos':[0,1,2,4,8,9,11,13,14,15,16],
 'technology-logos':[0,1,2,4,8,11,12,17],
};
const patch = (id,name,aliases,appearance,depictionTerms) => [id,{name,aliases,appearance,...(depictionTerms?{depictionTerms}:{})}];
export const definitions = Object.fromEntries([
 patch('lib-it-6','Microphone',['麦克风','话筒','microphone'],'立式话筒轮廓与支架；表示收音设备，不表示聊天窗口或任意沟通流程。',['麦克风','话筒','microphone']),
 patch('lib-it-8','Speaker',['扬声器','音箱','speaker'],'侧面喇叭轮廓与声波；表示播放声音的设备。',['扬声器','音箱','speaker']),
 patch('lib-it-23','Printer',['打印机','printer'],'带进纸与出纸结构的桌面打印机图案。',['打印机','printer']),
 patch('lib-architecture-8','Smartphone',['手机','智能手机','mobile phone'],'带屏幕、应用窗口和 Home 键的竖向智能手机；已移除源图外部 Device 名称。',['手机','移动端','移动 App','smartphone','mobile','iOS','Android']),
 patch('lib-it-22','Smartphone in circle',['圆形底手机','智能手机','mobile phone'],'圆形底中的智能手机；已移除源图外部 Device 名称。',['手机','移动端','移动 App','smartphone','mobile','iOS','Android']),
 patch('lib-it-20','Tower server',['服务器','server','塔式服务器','服务器机箱','tower server'],'正面立式塔式服务器机箱；不代表任意业务服务或应用。',['服务器','机箱','server','tower server','server hardware','server rack']),
 patch('lib-network-5','Rack server stack',['机架服务器','服务器堆叠','rack server'],'三台叠放的机架服务器；表示硬件部署，不是业务服务图标。',['服务器','机架','机房','rack server','server rack']),
 patch('lib-it-21','Desktop computer',['电脑','桌面计算机','desktop computer'],'桌面显示器与主机底座；可代表Web端访问终端，不是浏览器软件本体。已移除源图外部 Host 名称。',['电脑','计算机','桌面端','desktop','computer','PC','Web']),
 patch('lib-network-0','Desktop computer with keyboard (3D)',['电脑与键盘','桌面计算机','desktop computer'],'透视绘制的显示器和完整键盘；不是购物车、订单或应用标志。',['电脑','计算机','桌面端','desktop','computer','PC','Web']),
 patch('lib-it-9','Neural network',['神经网络','神经网络模型','neural network'],'圆形节点及连接线构成的神经网络；不是任意数据模型或结构图。',['神经网络','LLM','RAG','embedding','neural network','机器学习']),
 patch('lib-it-17','Cloud silhouette',['云朵','云平台','cloud'],'普通云朵轮廓；不是 API 网关、支付服务或通用后端。',['云朵','云服务','云平台','公有云','cloud']),
 patch('lib-it-16','Security shield',['盾牌','安全防护','security shield'],'盾牌外形，仅表示安全防护；不是网关、负载均衡器或全部业务服务。',['盾牌','防火墙','安全','防护','security','firewall','shield']),
 patch('lib-network-4','Network firewall (brick wall)',['网络防火墙','防火墙','firewall'],'砖墙形的网络防火墙图案；区别于普通安全盾牌。',['防火墙','firewall']),
 patch('lib-network-6','Switch',['交换机','网络交换机','Network switch','Ethernet switch','L2 Switch'],'网络交换机图案，表示交换设备。',['交换机','network switch','ethernet switch','L2 switch']),
 patch('lib-developer-icons-9','Cloud file',['云文件','cloud file'],'纸张内含云朵；表示云端文件，不是云平台或通用后端。',['云文件','cloud file']),
 patch('lib-developer-icons-2','Letter in envelope',['信封与信纸','信件','letter'],'打开的信封和信纸；表示信件，不是第三方应用或消息队列。',['信件','邮件','信封','letter','email','envelope']),
 patch('lib-developer-icons-14','Search file',['文件搜索','search file'],'纸张和放大镜组成的文件搜索图案；不是所有搜索服务的品牌图标。',['文件搜索','search file']),
 patch('lib-wireframe-41','Magnifying glass',['放大镜','搜索','检索'],'单独的放大镜轮廓，没有文件或特定产品标志。',['放大镜','搜索','检索','magnifying glass','search']),
]);
Object.assign(definitions,expansionDefinitions,classicBrandDefinitions,microsoft365Definitions);
Object.assign(definitions,systemSymbolDefinitions);
Object.assign(definitions,architectureReferenceDefinitions);
Object.assign(definitions,systemDesignDefinitions);
Object.assign(definitions,architectureComponentDefinitions);
Object.assign(definitions,drwnioDefinitions);
Object.assign(definitions,reviewedAdditionDefinitions);
Object.assign(definitions,discoveryDefinitions);
Object.assign(definitions,systemDefinitions);
Object.assign(definitions,infrastructureDefinitions);
Object.assign(definitions,topologyMaterialDefinitions);
Object.assign(definitions,specialtyDefinitions);
definitions['lib-software-logos-1']={family:'database',aliases:['数据库','数据存储','database'],depictionTerms:['数据库','数据存储','database','vector database','向量库'],appearance:'带透视椭圆与排线填充的圆柱数据库图案；表示数据存储，不是商品、订单或搜索服务本身。'};
definitions['lib-logos-25']={priority:30};
export const aliasesByName = {
 PostgreSQL:['Postgres','PostgreSQL数据库','PG数据库'],Redis:['Redis缓存'],RabbitMQ:['RabbitMQ消息队列'],Nginx:['NGINX','Nginx反向代理'],
 'Apache Airflow':['Airflow','工作流调度'],pandas:['Pandas'], 'scikit-learn':['sklearn','Scikit learn'],NumPy:['Numpy'],Jupyter:['Jupyter Notebook'],
 Terraform:['基础设施即代码'],Spring:['Spring Framework'],Paketo:['paketo.io'], 'JSON document':['JSON','JSON文档'],
 'Network load balancer':['负载均衡器','负载均衡','load balancer'],DNS:['域名解析','DNS解析'],Obsidian:['黑曜石'],
};
export function assetFamily(item) {
 if(item.packId==='kubernetes')return 'kubernetes-resource-'+item.name.toLowerCase();
 if(item.packId==='azure'&&item.name!=='Azure logo')return 'azure-service-'+item.name.toLowerCase();
 if(['aws','aws-serverless','aws-architecture'].includes(item.packId))return 'aws-'+item.name.replace(/^(AWS |Amazon )/,'').toLowerCase().replace(/[\s._-]+/g,'');
 if(item.packId==='google-cloud')return 'gcp-'+item.name.toLowerCase().replace(/[\s._-]+/g,'');
 if(['VSCode','Visual Studio Code'].includes(item.name))return 'visual-studio-code';
 const special={ 'Smartphone':'smartphone','Smartphone in circle':'smartphone','Tower server':'hardware-server','Rack server stack':'hardware-server','Desktop computer':'desktop-computer','Desktop computer with keyboard (3D)':'desktop-computer','Security shield':'security-shield','Network firewall (brick wall)':'network-firewall','Azure logo':'azure','python':'python','PHP':'php','php':'php','react':'react','vue':'vue','TensorFlow':'tensorflow' };
 return special[item.name]||item.name.toLowerCase().replace(/[\s._-]+/g,'');
}
export const genericCaptionPacks = new Set(['architecture','it','developer-icons','people']);
export const brandPacks = new Set(['logos','more-logos','tool-logos',...communityPacks.filter(p=>!p.kind||p.kind==='brand').map(p=>p.id)]);
