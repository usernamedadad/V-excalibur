# 自行部署

[返回项目介绍](../README.md) · [使用文档](README.md)

## 运行应用

使用 Node.js 24。应用包含服务端接口，需要支持 Next.js Route Handlers 和 SSE 流式响应的运行环境。

启动前，按下方「访问保护」选择部署模式，并在 `.env.local` 中填写配置。

```bash
npm ci --legacy-peer-deps
npm run build
npm start
```

默认访问 `http://localhost:3000`。部署到公网时配置 HTTPS；绑定自有域名不会改变应用的数据存储方式。

也可以使用仓库的 Dockerfile：

```bash
docker build -t v-excalibur .
docker run --rm -p 7860:7860 -e PUBLIC_API_PROTECTION=single-instance v-excalibur
```

访问 `http://localhost:7860`。此示例用于单个常驻容器。

通用容器配置见 [container.env.example](../deploy/container.env.example)。首次部署保持共享模型体验关闭，用户在网页中接入自己的 API 即可。

## 访问保护

生产 API 写操作需要显式配置访问保护。配置项见 [环境变量模板](../.env.local.example)。

| 配置 | 适用环境 |
| --- | --- |
| `PUBLIC_API_PROTECTION=single-instance` | 单进程常驻服务，内存限流随重启重置，不适用于多副本 |
| `PUBLIC_API_PROTECTION=redis` | 配置 Upstash Redis，在多实例间共享限流计数 |
| `PUBLIC_API_PROTECTION=platform` | 部署平台或反向代理已配置访问限流 |

自建反向代理应覆盖真实 IP 请求头，并按环境配置 `PUBLIC_API_TRUSTED_IP_HEADER`，确保应用读取的来源信息由可信代理提供。

共享模型状态和排队查询共用一分钟限流窗口：每个浏览器凭证 120 次、同一网络出口 3000 次、全站 6000 次。正常排队约每 1.2 秒查询一次，低于个人上限；查询计数与提交次数、每日绘图额度分开。超限返回 429，Redis 不可用时拒绝查询，不退回无保护的进程内计数。

## 模型配置

用户可以在「设置 → 模型」中连接自己的 API。若希望提供站点内置模型，请参考[环境变量模板](../.env.local.example)配置服务端模型与用量限制，密钥通过部署平台的私密环境变量保存。

### 内置免费模型

通过 OpenRouter 提供 Nemotron 3 Ultra 和 ERNIE 5.5 Flash Preview 免费版，默认使用 Ultra。需要一个 OpenRouter API Key，以及用于记录共享额度的 Upstash Redis。两者均有免费使用方式。

Ultra 可在模型卡片上选择思考模式。两款内置模型均仅支持文字输入；图片转图请连接支持图片的自定义 API。免费服务可能临时限流。

在服务端环境变量中填写以下配置，重启后即可在「设置 → 模型」中选择内置模型。默认只连接固定免费型号。

```dotenv
EXPERIENCE_PROVIDER=openrouter-free
EXPERIENCE_ENABLED=true
OPENROUTER_API_KEY=你的_OpenRouter_Key
UPSTASH_REDIS_REST_URL=你的_Redis_REST_URL
UPSTASH_REDIS_REST_TOKEN=你的_Redis_REST_TOKEN
EXPERIENCE_COOKIE_SECRET=至少32个随机字符
```

模型调用额度由全站共用；一张图可能需要多次调用。凭据只配置在服务端，无需让访问者填写。部署到公网时，仍需按上文配置访问保护与可信来源请求头。

### 可选的阿里云共享模型

在上述免费服务上添加 Qwen3.8-Flash（固定低等级思考），使用北京地域的百炼专用 API Key：

```dotenv
ALIYUN_SHARED_ENABLED=true
ALIYUN_SHARED_API_KEY=你的_北京百炼专用_Key
ALIYUN_SHARED_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
ALIYUN_SHARED_DAILY_CALL_LIMIT=200
ALIYUN_SHARED_TOTAL_CALL_LIMIT=1500
```

当前共享入口支持文字绘图与图片重绘，固定使用低等级思考，不显示思考开关。模型需要用户主动选择，不会从其他型号自动回退到付费型号。自定义 API 的优先级保持不变。
Qwen3.8-Flash 共享绘图单次模型输出上限为 36,000 Token，思考内容与最终回答共用此额度；其他内置模型及自定义 API 继续使用各自的输出策略。模型可能在额度用尽前自行结束；图形未完整生成时保留原画布。

初始模型上下文仍限制为 128 KiB；按次数限额的阿里云共享与 OpenRouter 免费模型允许续轮上下文增长至 1 MiB，用于保留素材回复、思考和修复草稿。旧金额制账户维持原有输入上限，避免超出费用预留。超过限制时分别提示初始输入或内部续轮上下文问题，不截断模型历史。

阿里云共享按服务端调用次数限额：全站每日最多 200 次、累计最多 1500 次。每日按北京时间零点重置；绘图、查素材、自动修复和已发出的失败调用均计次，排队或本地拒绝不计供应商调用。每人每日 15 次绘图限制不变。达到上限只停用阿里云共享，另外两款免费模型保持自己的额度。旧金额占用不再拦截调用；首次切换从现有任务迁移已发生的调用次数，换 Key 或重新部署不重置累计数。不要删除 Redis 账本或更改固定账户标识。

百炼仍按 Token 计费；项目不再根据估算金额预留或停用，调用上限不代表固定金额。服务端继续记录可取得的 Token 用量。建议专用 Key 只授权此型号，并配置服务器出口 IP 白名单；百炼控制台已有的预算停用设置由服务商独立执行，不会被项目配置取消。密钥不能使用 `NEXT_PUBLIC_` 前缀。

## 托管平台

应用需要支持 Next.js 服务端接口、流式响应和图片处理的运行环境，不能直接作为纯静态网站部署。使用托管平台时，请核对其运行时、上传限制和请求时限，并确保代理允许流式响应。

### Render

仓库提供 `render.yaml`，使用新加坡区域的免费 Docker Web Service。

1. 将仓库连接到 Render，选择 **New → Blueprint**。
2. 按提示填写 `OPENROUTER_API_KEY`、`UPSTASH_REDIS_REST_URL` 和 `UPSTASH_REDIS_REST_TOKEN`。Cookie 签名密钥会自动生成。
3. 部署完成后打开分配的地址，检查绘图、附件与保存重开，再在服务设置中绑定自己的域名。

此配置保留完整应用与内置免费模型。Render 免费实例闲置后会休眠，首次唤醒较慢；资源及流量额度以 [Render 官方说明](https://render.com/docs/free)为准。用户图稿仍保存在浏览器中。

## 更新与备份

### 私密反馈与管理页

首页提供「反馈」入口，画布不增加入口。维护者在 `/admin/feedback` 登录后查看文字、截图和联系方式，切换待处理／已处理状态。列表、截图及状态更新接口均检查管理员会话，反馈不会发布到 GitHub，也没有公开列表。

服务端启用 `FEEDBACK_ENABLED=true`，配置 `FEEDBACK_PASSWORD_HASH`（随机 16 字节盐的十六进制文本与 scrypt 64 字节摘要，使用冒号连接）和至少 32 字符的 `FEEDBACK_SESSION_SECRET`。登录原始密码仅由维护者保存，不能以 `NEXT_PUBLIC_` 变量提供。需要已有 Upstash Redis 和可信来源请求头配置，用于登录、提交与读取限流以及 8 小时管理员会话；退出登录会撤销会话，修改密码摘要也会使旧会话失效。

将 `FEEDBACK_STORAGE_DIR=/app/feedback` 映射到持久目录，例如 `./feedback-data:/app/feedback`；容器运行用户须能写入该目录。文字与截图不放入静态资源目录。截图只接受不超过 4MB 的 PNG、JPEG、WebP，解码后缩小并重新编码为 JPEG，去除原始图片元数据。最多保存约 500 条反馈，超过 90 天的记录在下次提交时清理；迁移服务器时单独备份此目录。开发默认目录为 `.data/feedback`。

### 自建服务器访问统计

阿里云实例通过 Caddy 记录完整 HTTP 请求日志，参考配置为 [caddy-access-logging.caddy](../deploy/aliyun/caddy-access-logging.caddy)。在主站及重定向站点分别导入 `access_logging site`、`access_logging www`，并将安全过滤规则复制到全局默认日志编码器，避免代理异常日志保存自定义模型请求头。应用配置前先执行 `caddy validate`，通过后使用 `caddy reload` 热加载。

日志保存在 Caddy 的持久化 `/data/access-logs/` 目录，不对外开放；请求和响应头不保存，仅提取 User-Agent、去掉查询参数的来源地址及页面类型，IP 使用散列标识。日志文件权限为 `600`，每天及达到 10MiB 时滚动，每个站点最多保留 14 份滚动文件，滚动文件最长保留 14 天。低流量下仍会定时滚动，避免当前文件长期累积。

统计脚本复制到服务器后，通过 SSH 执行：

```bash
/usr/libexec/platform-python /opt/v-excalibur/traffic-report.py
/usr/libexec/platform-python /opt/v-excalibur/traffic-report.py --date 2026-12-04
```

源码为 [traffic-report.py](../scripts/traffic-report.py)。统计北京时间当天的 HTML 页面加载量、按 IP 散列与浏览器信息近似去重的访客、热门页面、来源网站、小时分布及错误路径。静态资源、接口查询、已识别爬虫和运维验证不计为页面浏览。共享网络、代理、未知爬虫会影响近似访客数；站内不刷新页面的导航可能不计入，因此这些数据不能代替精确人数、停留时间或转化率。日志只从启用后开始积累，无法补回之前的访问。

共享文字绘图的服务端期限与编辑器一致：关闭思考时最多 5 分钟，默认或开启思考时最多 30 分钟；图片处理仍最多 5 分钟。队列运行租约使用同一期限，调用次数、输出上限及并发限制独立生效。生成流每 15 秒发送保活注释，收到明确的结束标记后释放连接；只有完整且校验通过的场景才进入最终保存。连接重试仅覆盖可确认尚未建立连接的临时故障，最多一次；Redis 预算预留失败及可能已经送达的请求不自动重放。

共享模型失败和取消的诊断存于私有 Redis 键 `autoflow:experience:diagnostic:v1:<任务 UUID>`，自动于 14 天后过期。仅保存任务编号、模型、目标类型、终止状态、固定错误分类、发生阶段、可用的 HTTP 状态码、耗时和时间戳；不保存提示词、图片、模型输出、原始错误、密钥、IP 或访客标识。图片不适合转绘单独记为 `unsupported_image`，不等同于系统故障；超时单独记为 `timeout`，取消本身不代表用户主动停止。历史失败无法补回错误原因。诊断写入失败仅产生固定运维告警，不改变生成与额度结算。

更新前备份环境配置。用户图稿保存在浏览器中，迁移域名或设备前，应在「我的项目」中导出工作区备份。

切换到调用次数限额时，应先停止旧应用进程，再启动新版本，避免旧代码在首次计数迁移后继续发出未计入新计数器的调用。迁移在 Redis 内原子完成，保留历史金额记录用于核查，不再以其阻止阿里云共享调用。
