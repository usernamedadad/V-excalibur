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

## 模型配置

用户可以在「设置 → 模型」中连接自己的 API。若希望提供站点内置模型，请参考[环境变量模板](../.env.local.example)配置服务端模型与用量限制，密钥通过部署平台的私密环境变量保存。

### 内置免费模型

通过 OpenRouter 提供 Nemotron 3 Ultra 和 ERNIE 5.5 Flash Preview 免费版，默认使用 Ultra。需要一个 OpenRouter API Key，以及用于记录共享额度的 Upstash Redis。两者均有免费使用方式。

Ultra 可在模型卡片上选择思考模式。两款内置模型均仅支持文字输入；图片转图请连接支持图片的自定义 API。免费服务可能临时限流。

在服务端环境变量中填写以下配置，重启后即可在「设置 → 模型」中选择内置模型。此模式只连接固定免费型号，不使用付费账户。

```dotenv
EXPERIENCE_PROVIDER=openrouter-free
EXPERIENCE_ENABLED=true
OPENROUTER_API_KEY=你的_OpenRouter_Key
UPSTASH_REDIS_REST_URL=你的_Redis_REST_URL
UPSTASH_REDIS_REST_TOKEN=你的_Redis_REST_TOKEN
EXPERIENCE_COOKIE_SECRET=至少32个随机字符
```

模型调用额度由全站共用；一张图可能需要多次调用。凭据只配置在服务端，无需让访问者填写。部署到公网时，仍需按上文配置访问保护与可信来源请求头。

## 托管平台

应用需要支持 Next.js 服务端接口、流式响应和图片处理的运行环境，不能直接作为纯静态网站部署。使用托管平台时，请核对其运行时、上传限制和请求时限，并确保代理允许流式响应。

### Render

仓库提供 `render.yaml`，使用新加坡区域的免费 Docker Web Service。

1. 将仓库连接到 Render，选择 **New → Blueprint**。
2. 按提示填写 `OPENROUTER_API_KEY`、`UPSTASH_REDIS_REST_URL` 和 `UPSTASH_REDIS_REST_TOKEN`。Cookie 签名密钥会自动生成。
3. 部署完成后打开分配的地址，检查绘图、附件与保存重开，再在服务设置中绑定自己的域名。

此配置保留完整应用与内置免费模型。Render 免费实例闲置后会休眠，首次唤醒较慢；资源及流量额度以 [Render 官方说明](https://render.com/docs/free)为准。用户图稿仍保存在浏览器中。

## 更新与备份

更新前备份环境配置。用户图稿保存在浏览器中，迁移域名或设备前，应在「我的项目」中导出工作区备份。
