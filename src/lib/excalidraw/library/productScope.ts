import type { DesignLibraryItem } from './metadata';
import { normalizeLibraryName } from './metadata';
import { matchesLibraryTerm } from './matchTerm';

type Product = { ecosystem: MaterialEcosystem; shortName: string };
type Identity = Pick<DesignLibraryItem, 'name' | 'aliases'>;
const genericNames = /^(?:service|tasks?|events?|rule|stream|crawler|data lake|data catalog|datacatalog|instances?|DB instance|spot instance|endpoint|console|support|documents|billing|cloud APIs|agent|model|logs?|queue|table|notebook|train|backup|alarm|dashboard|scheduler|automation|config|organizations|CLI|cloud|functions?|storage|virtual machines?|virtual network|API Management|API Gateway|WAF|network firewall|workflow|workflows|vm manager|data pipeline|event bus|location service|discovery agent|parameter store|session manager|internet gateway|nat gateway|flow logs|vpn connection)$/i;
const ecosystems = {
  aws: /亚马逊云|\b(?:AWS|Amazon Web Services)\b/i,
  gcp: /谷歌\s*云|\bGCP\b|\bGoogle\s*(?:Cloud\b|云|architecture\b)|(?:\bGoogle|谷歌)\s*(?:的\s*)?(?:(?:应用|系统|部署|云)\s*)?架构/i,
  azure: /微软云|\bAzure\b/i,
  kubernetes: /\b(?:Kubernetes|K8s)\b/i,
  vmware: /\b(?:VMware|vSphere|ESXi|NSX[- ]?T|vCenter)\b/i,
  oci: /甲骨文云|\bOracle Cloud(?: Infrastructure)?\b|\bOCI\s*(?:云|架构|部署|architecture\b)/i,
};
export type MaterialEcosystem = keyof typeof ecosystems;
export const materialEcosystems = ['aws','gcp','azure','kubernetes','vmware','oci'] as const satisfies readonly MaterialEcosystem[];
const prefixes: Record<string,MaterialEcosystem> = {
  aws:'aws', amazon:'aws', 'google cloud':'gcp', gcp:'gcp', azure:'azure', 'microsoft azure':'azure',
  kubernetes:'kubernetes', k8s:'kubernetes', vmware:'vmware', oci:'oci', 'oracle cloud':'oci', 'oracle cloud infrastructure':'oci',
};
// A broad ecosystem request needs a small useful starting vocabulary, not every
// billing tool, migration helper and resource subtype in the source collection.
const discovery = {
  aws: /^(?:EC2|ECS|ELB|ALB|Lambda|API Gateway|S3|RDS|DynamoDB|SQS|SNS|CloudFront|VPC|IAM|CloudWatch)$/i,
  gcp: /^(?:Compute Engine|Cloud Run|Cloud Functions|API Gateway|Cloud Storage|Cloud SQL|Pub\/Sub|VPC|Cloud Logging|Cloud Load Balancing|BigQuery|GKE)$/i,
  azure: /^(?:Virtual Machine|Virtual Machines|App Service|Functions|Storage|SQL Database|Virtual Network|API Management)$/i,
  kubernetes: /^(?:Deployment|Service|Ingress|Pod|ConfigMap|Secret|Namespace|PersistentVolumeClaim)$/i,
  vmware: /^(?:ESXi|vCenter|NSX Manager|NSX Edge|vApp|Tanzu)$/i,
  oci: /^(?:Virtual Machine|Virtual Cloud Network|Load Balancer|Object Storage|Autonomous Database|Vault|Monitoring|Bastion)$/i,
};
const qualifiedOnly: Partial<Record<MaterialEcosystem,RegExp>> = {
  azure: /^(?:Connection|Firewall(?: Policy| Manager)?|Load Balancer|IP Group|Bastion|Disk|Public IP Address|Network Interface|DNS Zone|Private DNS|Subscription|Resource Group|Route Table|Storage Account|Data Share|Active Directory|Service Endpoint)$/i,
  kubernetes: /^(?:Job|User|Volume|Namespace|Deployment|Secret|Ingress|Group|Role|Node|Gateway|API Server|Scheduler|Controller Manager|Cloud Controller Manager)$/i,
  oci: /^(?:Alarms|Events|Monitoring|Auditing|Encryption|Compartments|Load Balancer|Bastion|Vault|Vulnerability Scanning|Object Storage|File Storage|Block Storage|Security List|Network Security Group)$/i,
};
const purposes: [RegExp, RegExp][] = [
  [/数据库|数据存储|\b(?:database|databases)\b/i, /RDS|Aurora|DynamoDB|DocumentDB|Neptune|Timestream|Keyspaces|Cloud SQL|Spanner|Firestore|SQL Database/i],
  [/文件|对象存储|存储桶|\b(?:files?|object storage|bucket)\b/i, /^(?:S3|EFS|EBS|Cloud Storage|Storage|Blob Storage)$/i],
  [/缓存|\b(?:cache|caching|Redis)\b/i, /ElastiCache|MemoryDB|Memorystore|Redis/i],
  [/消息|队列|事件|\b(?:messages?|messaging|queues?|events?)\b/i, /^(?:SNS|SQS|MQ|EventBridge|Event bus|Scheduler|Pub\/Sub|Service Bus|Event Grid)$/i],
  [/无服务器|函数|\b(?:serverless|functions?)\b/i, /^(?:Lambda|Fargate|AppSync|Step Functions|API Gateway|Cloud Run|Cloud Functions|Functions)$/i],
  [/容器|编排|\b(?:containers?|Kubernetes)\b/i, /^(?:EKS|ECS|ECR|Fargate|Kubernetes Engine|Artifact Registry)$/i],
  [/机器学习|大模型|智能体|\b(?:LLM|AI|machine learning)\b/i, /Bedrock|SageMaker|Vertex AI|AI Platform/i],
  [/日志|监控|链路追踪|\b(?:logs?|logging|monitoring|tracing)\b/i, /CloudWatch|X-Ray|Cloud Logging|Cloud Monitoring|Cloud Trace|Monitor/i],
  [/网络|子网|负载均衡|网关|\b(?:network|subnet|load balancer|gateway)\b/i, /^(?:VPC|ELB|ALB|NLB|Internet gateway|NAT gateway|Transit Gateway|API Gateway|Virtual Network|Load Balancing)$/i],
  [/预算|费用|成本|账单|\b(?:budget|billing|costs?)\b/i, /Budgets|Cost Explorer|Cost & Usage|Billing/i],
  [/数据湖|数据仓库|数据分析|流处理|\b(?:data lake|warehouse|analytics|stream processing)\b/i, /Athena|Redshift|Lake Formation|Kinesis|Glue|EMR|QuickSight|BigQuery|Dataflow/i],
  [/构建|发布|部署流水线|持续集成|\b(?:build|deployment|CI.?CD|DevOps)\b/i, /CodeBuild|CodeCommit|CodeDeploy|CodePipeline|Cloud Build|Cloud Deploy|DevOps/i],
  [/数据同步|数据迁移|文件传输|\b(?:data sync|migration|file transfer)\b/i, /DataSync|Transfer Family|Migration|Database Migration|Storage Transfer/i],
  [/身份|权限|密钥|安全|鉴权|\b(?:identity|permissions?|security|authentication|encryption)\b/i, /IAM|KMS|Cognito|Secrets Manager|GuardDuty|Security|WAF|Identity|Key Management/i],
  [/工作流|流程编排|\b(?:workflows?|orchestration)\b/i, /Step Functions|Workflows|Cloud Composer|Logic Apps/i],
  [/物联网|\bIoT\b/i, /IoT/i],
];
function productIdentity(item: Identity): Product | undefined {
  const match = item.name.match(/^(AWS|Amazon|Google Cloud|GCP|Microsoft Azure|Azure|Kubernetes|K8s|VMware|Oracle Cloud(?: Infrastructure)?|OCI)\s+(.+)$/i);
  if (!match || /^logo$/i.test(match[2])) return;
  return { ecosystem:prefixes[match[1].toLowerCase()], shortName:match[2] };
}
export const materialEcosystem = (item:Identity) => productIdentity(item)?.ecosystem;
export const requestedMaterialEcosystems = (prompt:string) => materialEcosystems.filter(key=>ecosystems[key].test(prompt));

/** Share the same product names between the scoped tool and final binding. */
export function ecosystemMaterialNames(item:Identity) {
  const product=productIdentity(item);
  if(!product)return [item.name,...item.aliases||[]];
  const terms=[item.name,product.shortName,...item.aliases||[]];
  if(product.ecosystem==='gcp'&&/^Cloud\s/i.test(product.shortName))terms.push('Google '+product.shortName);
  const shortAliases=terms.flatMap(term=>{
    const alias=productIdentity({name:term});
    return alias?.ecosystem===product.ecosystem?[alias.shortName]:[];
  });
  return [...new Set([...terms,...shortAliases])];
}
export function mentionsProduct(item: Identity, prompt: string): boolean {
  const product = productIdentity(item); if (!product) return false;
  const qualified = [item.name, ...(item.aliases || [])].filter(term => productIdentity({name:term})?.ecosystem===product.ecosystem
    || /^(?:亚马逊|谷歌云|微软云|甲骨文云)/.test(term));
  if (qualified.some(term => matchesLibraryTerm(prompt, normalizeLibraryName(term)))) return true;
  const short = product.shortName;
  if(qualifiedOnly[product.ecosystem]?.test(short))return false;
  return !genericNames.test(short) && (short.length >= 3 || short === 'S3')
    && matchesLibraryTerm(prompt, normalizeLibraryName(short));
}
/** Undefined leaves reviewed generic artwork and ordinary brand logos alone.
 * Existing instances, explicit stock requests and personal preferences are
 * preserved by the caller, independently of this suggestion policy. */
export function productCandidateInScope(item: Identity, prompt: string): boolean | undefined {
  const product = productIdentity(item); if (!product) return;
  if (mentionsProduct(item, prompt)) return true;
  if (!ecosystems[product.ecosystem].test(prompt)) return false;
  return matchesLibraryTerm(prompt, normalizeLibraryName(product.shortName)) || discovery[product.ecosystem].test(product.shortName)
    || purposes.some(([request, subject]) => request.test(prompt) && subject.test(product.shortName));
}

/** Resolve a product named in the plan within an ecosystem chosen by the user.
 * A generic role from another diagram cannot pick a product through this path. */
export function exactEcosystemMaterial(label: string, pool: DesignLibraryItem[], prompt: string) {
  const requested = normalizeLibraryName(label);
  if (!requested) return;
  const namedProduct = productIdentity({name: label});
  const matching = pool.filter(item => {
    const product = productIdentity(item);
    if (!product) return false;
    const scoped = ecosystems[product.ecosystem].test(prompt);
    if (!scoped && !mentionsProduct(item, prompt)) return false;
    if (namedProduct && namedProduct.ecosystem !== product.ecosystem) return false;
    const qualifiedShortName = namedProduct && normalizeLibraryName(namedProduct.shortName);
    const terms=scoped?ecosystemMaterialNames(item):[item.name,product.shortName,...item.aliases||[]];
    return terms
      .some(term => {
        const name = normalizeLibraryName(term);
        return name === requested || name === qualifiedShortName;
      });
  });
  return matching.length === 1 ? matching[0] : undefined;
}
