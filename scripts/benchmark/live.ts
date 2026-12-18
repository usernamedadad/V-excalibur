// Deliberately opt-in. No browser credentials, shared allowance or Redis required.
import { withExperienceModelPolicy } from '../../src/lib/server/experience/modelPolicy';
import { ALIYUN_SHARED_OUTPUT_LIMIT } from '../../src/lib/server/experience/aliyunShared';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { POST } from '../../src/app/api/excalidraw/stream/route';
import { readSse } from '../../src/lib/excalidraw/native/sse';
import { needsLibraryLookup } from '../../src/lib/excalidraw/library/subjectPlanning';
import { sceneEditSignature } from '../../src/lib/diagram/planning/draftScene';
import type { NativeEvent, NativeRecord } from '../../src/lib/excalidraw/native/protocol';
import type { SceneElement } from '../../src/lib/excalidraw/native/design';

const cases = new Map([
  ['vod', '给视频平台团队画一张 AWS 点播架构图。视频上传到源 S3 后触发 Lambda，由 Step Functions 编排接收、转码和发布。MediaConvert 把多种清晰度的成片写到目标 S3，观众经 CloudFront 观看。工作流用 DynamoDB 记录状态，转码完成或出错时经 EventBridge 通知 Lambda，失败经 SNS 通知值班人员。区分媒体流、控制和异常，清楚区分两个桶。'],
  ['observe', '为值班手册画 Prometheus 监控架构。服务发现给 Prometheus 提供目标，Prometheus 主动拉取 API、节点 Exporter、Pushgateway 三路指标；短任务只推到 Pushgateway。标明本地 TSDB、规则评估和远程写入。Grafana 通过 PromQL 查询。告警交给 Alertmanager 分组去重，再按严重度发到 Slack 或 PagerDuty。区分查询、采集和告警方向。'],
  ['rollout', '给发布工程师画 Argo Rollouts 渐进式发布流程图。发布新版本，先分配 5% 流量，等待 5 分钟，启动 AnalysisRun 查询 Prometheus 的错误率与延迟。分析成功，放量到 25%、50%、100%，每次放量前重复检查；指标失败，流量切回稳定版并通知负责人；结果不确定则暂停，人工决定重试或中止。画清楚回路与终态。'],
  ['airflow', '给数据工程新人画一张 Airflow 3 分布式执行架构图。DAG Bundle 提供版本化代码给 DAG Processor 和 Worker。Processor 解析并将序列化 DAG 写入元数据库，Scheduler 读取后通过 Executor 和消息队列分发任务。Worker 经 Execution API 更新任务状态，API Server 读写元数据库，运维人员从 Web UI 查看运行情况。补充 Triggerer 对延迟任务的异步等待与唤醒，以及远端日志存储。标出哪些组件能直接访问数据库。'],
  ['billing', '为后端评审画 Stripe 订阅续费 Webhook 的时序图。参与方是 Stripe、接收端、事件表、消息队列、Worker、权限服务。验签失败返回 400；验签通过按 event.id 去重，已处理返回 200，新事件落库入队后快速响应。Worker 异步处理 invoice.paid 时续期，invoice.payment_failed 时通知催收，订阅删除时撤销权限。暂时失败重试，超过上限送入死信队列。清楚区分同步响应与异步分支。'],
  ['checkout', '画一个网店下单流程图，横向布局。提交订单后检查库存，库存不足就提示补货，有货则锁定库存并发起支付。支付成功后创建发货单，支付失败则释放库存并通知用户。标明每个分支条件。'],
  ['shop', '画一个 Kubernetes 网店部署：Ingress、Web 和 API Deployment 及对应 Service 和 Pod、带持久卷的 Redis StatefulSet、ConfigMap、Secret，以及 API 自动扩缩容。'],
  ['events', '画一张订单事件架构图。从左到右，订单服务写入 PostgreSQL 并向 Kafka 发布订单事件，库存服务和通知服务各自消费事件。库存服务更新 Redis，通知服务调用邮件网关。使用素材库中的产品图标。'],
  ['rename', '只把备货改为打包，保留其他内容和位置。'],
  ['restyle', '把标题改为“订单处理流程”，用浅黄色填充库存服务的背景。保留其他图形、文字和连线。'],
]);

async function run() {
  const [name, tag] = process.argv.slice(2);
  const local = process.env.DIAGRAM_CASES;
  const extra: { name: string; prompt: string }[] = local ? JSON.parse(readFileSync(local, 'utf8')) : [];
  const prompt = cases.get(name) ?? extra.find(test => test.name === name)?.prompt;
  const env=existsSync('.env.local')?parseEnv(readFileSync('.env.local','utf8')):{};
  const localKey=env.LLM_BASE_URL?.startsWith('https://dashscope.aliyuncs.com/')?env.LLM_API_KEY:undefined;
  const apiKey = env.DASHSCOPE_API_KEY || localKey || process.env.DASHSCOPE_API_KEY;
  if (!/^[\w-]{1,40}$/.test(name) || !prompt || !tag || !/^[\w-]{1,40}$/.test(tag) || !apiKey) {
    throw Error('Set DASHSCOPE_API_KEY and supply a valid case and a new run tag.');
  }
  const dir = 'output/benchmark';
  mkdirSync(dir, { recursive: true });
  const file = dir + '/' + tag + '-' + name;
  const modelId = process.env.DIAGRAM_MODEL ?? 'qwen4-max';
  if (!['qwen4-max','deepseek-v4.1-flash-1214'].includes(modelId)) throw Error('Unknown benchmark model');
  const shared = process.env.DIAGRAM_EFFORT === 'shared-low';
  const off = process.env.DIAGRAM_EFFORT === 'none';
  const low = shared || process.env.DIAGRAM_EFFORT === 'low';
  const limits:number[] = [];
  let inputTokens=0, outputTokens=0;
  const baseUrl = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
  const elements: SceneElement[] = name === 'restyle'
    ? JSON.parse(readFileSync('scripts/benchmark/cases/order.excalidraw', 'utf8')).elements : name === 'rename'
    ? ['下单', '备货', '发货'].map((text, i) => ({
      type: 'text', id: 'step' + i, text, originalText: text, x: i * 180, y: 100,
      width: 48, height: 30, fontSize: 24, fontFamily: 5, lineHeight: 1.25,
    })) : [];
  const body = { projectId: 'benchmark', ...(low ? {reasoningEffort:'low'} : off ? {reasoningEffort:'none'} : {}), runId: randomUUID(), prompt, intentPrompt: prompt,
    mode: elements.length ? 'edit' : 'generate', elements, selectedIds: name === 'rename' ? ['step1'] : [],
    baseRevision: sceneEditSignature(elements), detailLevel: 'overview', libraryCatalogue: needsLibraryLookup(prompt) };
  writeFileSync(file + '.request.json', JSON.stringify(body), { flag: 'wx' });
  const send = globalThis.fetch;
  const start = Date.now();
  const calls: number[] = [];
  const records: NativeRecord[] = [];
  let firstShapeMs: number | undefined;
  let failure: {stage:string;code:string} | undefined;
  let complete = false;
  let overview = false;
  const signal = AbortSignal.timeout(240_000);
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.href !== baseUrl + '/chat/completions' || calls.length >= 3 ||
        JSON.parse(String(init?.body)).model !== modelId) throw Error('Benchmark request guard');
    const wire = JSON.parse(String(init?.body));
    if (off && wire.enable_thinking !== false) throw Error('Expected thinking off');
    if (low && (wire.enable_thinking !== true || wire.reasoning_effort !== 'low')) throw Error('Expected low effort');
    if (shared && wire.max_tokens !== ALIYUN_SHARED_OUTPUT_LIMIT) throw Error('Shared output limit mismatch');
    limits.push(wire.max_tokens);
    calls.push(0);
    const res = await send(input, { ...init, redirect: 'error', signal: AbortSignal.any([signal, ...(init?.signal ? [init.signal] : [])]) });
    calls[calls.length - 1] = res.status;
    return res;
  };
  try {
    const invoke = () => POST(new Request('http://localhost/api/excalidraw/stream', {
      method: 'POST', signal, body: JSON.stringify(body), headers: {
        'content-type': 'application/json',
        'x-autoflow-model': encodeURIComponent(JSON.stringify({ apiKey, modelId, baseUrl, ...(shared ? {maxOutputTokens:ALIYUN_SHARED_OUTPUT_LIMIT} : {}) })),
      },
    }));
    const response = await (shared ? withExperienceModelPolicy(invoke,(async (prompt,completion,receipt)=>{
      if (!receipt) {inputTokens+=prompt; outputTokens+=completion;}
    }),false,undefined,undefined,{fixedThinking:'low'}) : invoke());
    if (!response.ok || !response.body) throw Error('Route HTTP ' + response.status);
    for await (const message of readSse(response.body)) {
      const event: NativeEvent = JSON.parse(message);
      if (event.type === 'generation-reset') records.length = 0;
      if (event.type === 'record') {
        records.push(event.record);
        if (event.record.type === 'upsert') firstShapeMs ??= Date.now() - start;
      }
      if (event.type === 'complete') { complete = true; overview = !!event.presentation; }
      if (event.type === 'error') {
        if(event.diagnostic) failure={stage:event.diagnostic.stage,code:event.diagnostic.code};
        const category = ['模型输出被截断','模型在思考阶段已达到服务端输出预算','Shared output limit mismatch','模型连接提前结束','模型在开始绘图后又尝试查库','模型工具调用未完整结束','模型服务返回错误','模型在结束后继续输出','模型超出允许的素材查询轮次','模型工具调用索引无效','Benchmark request guard','Expected low effort','素材查询达到上限','模型输出','模型响应','模型返回','超时','JSON'].find(key=>event.message.includes(key));
        if (!failure) failure={stage:'stream',code:category ?? 'unclassified'};
        throw Error('Stream failed');
      }
    }
    if (!complete) throw Error('Incomplete stream');
    writeFileSync(file + '.request.json', JSON.stringify({ ...body, overview }));
    writeFileSync(file + '.records.json', JSON.stringify(records));
  } finally {
    globalThis.fetch = send;
    const result = { name, modelId, low, off, shared, limits, inputTokens:inputTokens||undefined, outputTokens:outputTokens||undefined, failure, complete, calls, firstShapeMs, elapsedMs: Date.now() - start, records: records.length };
    writeFileSync(file + '.result.json', JSON.stringify(result));
    console.log(result);
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
