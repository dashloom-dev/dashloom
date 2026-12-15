# Dashloom Community

[English](README.md) · 简体中文

[![最新版本](https://img.shields.io/github/v/release/dashloom-dev/dashloom?style=flat-square&color=136f58)](https://github.com/dashloom-dev/dashloom/releases/latest)
[![持续集成](https://github.com/dashloom-dev/dashloom/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/dashloom-dev/dashloom/actions/workflows/ci.yml)
[![MIT 许可证](https://img.shields.io/badge/license-MIT-136f58?style=flat-square)](LICENSE)
[![Node.js 22.13 或更高版本](https://img.shields.io/badge/Node.js-22.13%2B-276749?style=flat-square)](package.json)

**把多个产品的经营数据放进一个自己托管的后台。** 打开 Dashloom，可以一起看收入、流量、搜索表现和基础设施状态。发现某个指标变了，就沿着产品、来源和日期查下去。

[本地安装](#本地安装) · [用四行数据上手](#首次使用教程) · [产品功能](#产品功能) · [生产部署](#生产部署) · [延伸文档](#延伸文档) · [使用云服务](https://dashloom.dev/zh)

![社区版数据大盘展示 35,010 条观测记录、六项指标以及三个产品近 30 天的收入趋势和排行](docs/images/readme/dashboard-zh.png)

*所有截图均来自本地运行的 Community v0.7.3。产品、账号和业务指标均为演示数据。新建工作空间默认为空。*

## 从总收入看到单个产品的变化

图中三个产品近 30 天合计收入 **14,994.60 美元**，较前 30 天增长 9.7%，其中 Atlas Notes 贡献了 7,744 美元。把时间缩短到最近两个完整的 7 天，Folio Kit 的搜索点击却下降了 28.6%，收入也下降了 22.7%。[查看这两条变化](#追查一项变化)，就知道下一步可以从哪些数据入手。

- **先看数据。** 看板、周期对比、目标进度和变化提醒都可以直接使用，无需模型密钥。
- **自己决定向模型发送什么。** 指标、凭证和报告保存在自己的数据库里。使用 AI 报告时，Dashloom 会把问题和选定的数据发给你配置的 OpenAI 兼容服务，使用你自己的密钥。
- **独立部署。** 社区版包含应用、数据库结构、连接器和定时任务，可以独立运行，无需 Dashloom Cloud 账号或订阅。

### v0.7.3 更新

修复中文后台刷新时可能出现的 React #418 错误。各页面在 React 接管后再翻译动态内容，同步和报告时间也会在此时切换到浏览器所在时区。

后台跟随系统的亮色或暗色设置，图表线条、日期和图例同步切换。本文截图均使用亮色模式。

从 v0.7.2 升级无需迁移或回填数据。[本次发布说明](docs/releases/v0.7.3.md) · [全部版本](https://github.com/dashloom-dev/dashloom/releases)

### 大批量数据如何统计

数据大盘、图表和产品数据页会统计本期与上期符合条件的全部记录，超过 3 万条也能完整对比。D1 或 PostgreSQL 先在数据库中汇总，再由应用每页读取 4,096 个分组。界面的“本期数据点”仍按原始记录数统计。

产品健康评分和目标进度也改为按完整周期计算。平均值保留各日样本权重。同一天有多条快照时，先看采集时间，时间相同再按记录 ID 取最新值。

已保存的报告会保留原始快照。

## 本地安装

准备 **Node.js 22.13+** 和 **npm 10+**。本地开发使用由 Wrangler 在本机运行的 D1，项目开发依赖已包含 Wrangler。

### 1. 安装依赖

```bash
git clone https://github.com/dashloom-dev/dashloom.git
cd dashloom
npm ci
```

### 2. 配置本地登录

在仓库根目录新建 `.dev.vars`。将下面的命令**执行两次**，分别用两次生成的随机值替换配置中的两个占位符。

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

```dotenv
BETTER_AUTH_SECRET=replace-with-first-generated-value
CREDENTIALS_ENCRYPTION_KEY=replace-with-second-generated-value
BETTER_AUTH_URL=http://localhost:3000
AUTH_REQUIRE_EMAIL_VERIFICATION=false
DASHLOOM_DEFAULT_LOCALE=zh-CN
```

社区版使用部署级语言设置，英文界面请改成 `DASHLOOM_DEFAULT_LOCALE=en`。Google 登录、邮件和定时任务等可选配置见 [.dev.vars.example](.dev.vars.example)。不要把 `.dev.vars` 提交到 Git。

### 3. 初始化 D1 并启动应用

```bash
npm run db:migrate:local
npm run db:status:local
npm run dev
```

打开 [localhost:3000](http://localhost:3000) 注册账号，系统会自动创建工作空间。本地命令使用 `wrangler.jsonc` 里的 `dashloom-d1`，数据保存在 `.wrangler/` 目录。

## 首次使用教程

先用四行订单数据验证周期对比，整个过程无需连接外部服务。

1. 打开 **产品 → 添加产品**，新建一个名为 `Orders Demo` 的测试产品。
2. 在终端运行以下命令。它会按当天的 UTC 日期生成四行数据。

   ```bash
   node -e "for (const [days, orders] of [[9,38],[8,42],[2,48],[1,52]]) console.log(new Date(Date.now()-days*86400000).toISOString().slice(0,10)+',orders,'+orders)"
   ```

3. 进入 **数据 → 数据源 → 自定义与计算 → 开放导入**。选择 `Orders Demo`，来源保留默认的“自定义”，粘贴四行输出，不加表头，然后点击 **导入指标**。
4. 打开 **数据 → 图表**，选择 `Orders Demo`、`Orders` 和 **7 天**，点击 **应用筛选**。

预期结果是 **本期 100 单，比上一周期增长 25%**。本期两天的订单分别是 48 和 52，上期分别是 38 和 42。如果结果不一致，先核对产品和时间窗口。

## 产品功能

### 在相同日期范围内比较产品

进入 **数据 → 图表** 查看每日变化。选中单个产品后，还可以按来源对比。美元和欧元收入在筛选器中分开显示。下图三个产品近 **28 天**的收入合计约为 **14,090 美元**，首页大盘采用的是 30 天窗口。

![图表页按美元筛选，分别显示 Atlas Notes、Folio Kit 和 Tideboard 近 28 天的收入曲线](docs/images/readme/charts-zh.png)

| 页面 | 时间范围 | 适合查看 |
| --- | --- | --- |
| 总览 | 30 天 | 最新数据日、原始记录数和主要指标 |
| 数据大盘 | 7、30、90 天 | 截至最新数据日的产品排行与趋势 |
| 按产品查看、图表 | 7、28、90 天 | 截至今天的每日数值、各产品或各来源的差异 |
| 明显变化 | 两个完整的 7 天 | 排除今天尚未结束的部分数据后，再比较变化 |

<details>
<summary>查看工作空间总览与预设视图</summary>

![工作空间总览展示三个活跃产品、最新数据日和六项指标的环比](docs/images/readme/overview-zh.png)

预设视图包括独立开发者、SaaS 收入、SEO 增长、基础设施运维和 Agency 客户。进入 **设置 → 界面与视图** 保存产品范围和常用指标。总览会沿用“独立开发者”的默认视图。[数据大盘配置指南](docs/dashboard-views.zh-CN.md)

</details>

### 追查一项变化

打开 **AI 报告 → 明显变化**，信号雷达会先计算两个完整周期的差异。示例中，Folio Kit 的搜索点击从 946 降到 675，Stripe 收入从 1,040.80 美元降到 804.33 美元。两者同时下降，还不能确定原因。可以先找出点击流失最多的落地页，再检查这些页面带来的付费转化是否也减少了。

![Folio Kit 的两条变化记录，搜索点击下降 28.6%，Stripe 收入下降 22.7%](docs/images/readme/signal-radar-zh.png)

需要生成报告时，先在 **设置 → 模型设置** 中添加自己的服务，再到 **AI 报告 → 生成报告** 选择产品和分析师。例如，可以请它回答下面的问题。

> Folio Kit 哪些页面损失的搜索点击最多？请列出对应日期和指标。如果要判断收入下滑是否与这些页面有关，还缺哪些数据？

Agent 最多可对已导入的搜索词和页面明细进行两轮只读查询，流式返回答案并保存当次数据快照。核对引用后，可以把结论转为[待办任务](docs/agent-action-center.zh-CN.md)，再[跟进结果](docs/agent-growth-missions.zh-CN.md)。

### 接入自己的数据

为每个应用或客户创建一个产品。进入 **数据 → 数据源**，授权并绑定对应资源，执行一次同步。回到 **产品 → 全部产品**，核对最新数据日期以及已存储的数据点数。

| 数据类型 | 支持的来源 |
| --- | --- |
| 流量和搜索 | [Google Analytics 与 Search Console](docs/google-cloud-setup.zh-CN.md)、[Bing Webmaster](docs/bing-webmaster-setup.zh-CN.md) |
| 收入 | [Stripe](docs/stripe-revenue-setup.zh-CN.md)、[Lemon Squeezy](docs/lemon-squeezy-setup.zh-CN.md)、[Creem](docs/creem-setup.zh-CN.md)、[Polar](docs/polar-setup.zh-CN.md)、[Paddle](docs/paddle-setup.zh-CN.md) |
| 基础设施与交付 | Cloudflare Workers/R2/Pages/Queues、[GitHub](docs/github-setup.zh-CN.md)、[Vercel](docs/vercel-setup.zh-CN.md) |
| 业务指标 | [D1 只读查询](docs/d1-business-metrics.zh-CN.md)、[自定义 REST](docs/custom-rest-setup.zh-CN.md)、[计算指标](docs/calculated-metrics.zh-CN.md)、手动导入和 [TypeScript SDK](sdk/typescript/README.md) |

<details>
<summary>查看数据源目录与每个产品的数据覆盖情况</summary>

![数据源按用途分组，展示接入指南和连接状态](docs/images/readme/sources-zh.png)

![产品列表和覆盖情况卡片，按产品列出已连接来源、已存储记录及最新数据日期](docs/images/readme/products-zh.png)

</details>

## 生产部署

首次部署请创建独立的社区版数据库，与 Dashloom Cloud 和预发布数据库分开。托管应用和读取平台指标需要分别授权。要分析某个平台的数据，请单独配置对应的连接器。

| 部署指南 | 运行环境 | 应用数据库 |
| --- | --- | --- |
| [Cloudflare Workers](docs/deployment-cloudflare.zh-CN.md) | Vinext | 名为 `DB` 的原生 D1 绑定 |
| [Vercel 或 AWS](docs/deployment-next.zh-CN.md) | Node.js 上的 Next.js | Remote D1 或 [Supabase PostgreSQL](docs/supabase-setup.zh-CN.md) |

如果已自定义 D1 库名，请保留原有 `database_name`。Cloudflare Worker 每 15 分钟触发一次定时任务。在 Node.js 上，需要配置调度器调用受保护的维护与报告接口。新部署接入流量前，请在目标数据库上确认迁移结果。

[自动同步](docs/automatic-sync-and-retention.zh-CN.md) · [定时报告](docs/automated-reports.zh-CN.md) · [备份与恢复](docs/backup-and-recovery.zh-CN.md)

<details>
<summary>查看 Workers、Remote D1 和 Supabase 的环境变量</summary>

| 变量 | 是否必需 | 用途 |
| --- | --- | --- |
| `BETTER_AUTH_SECRET` | 是 | 签名认证状态，至少 32 个字符。 |
| `BETTER_AUTH_URL` | 是 | Better Auth 使用的应用标准 Origin。 |
| `CREDENTIALS_ENCRYPTION_KEY` | 是 | 在服务端加密连接器和 BYOK 凭证。 |
| `CREDENTIALS_ENCRYPTION_KEY_PREVIOUS` | 可选 | 逗号分隔的旧加密密钥（每个至少 32 个字符），用于零停机轮换凭证加密密钥。 |
| `REPORT_CRON_SECRET` | 建议 | 通过恒定时间 Bearer 校验保护手动 Cron 路由，必须使用独立随机值。 |
| `OPENAI_MODEL_ENDPOINT_HOSTS` | 可选 | 逗号分隔的主机名列表，除自动识别 `/*-openai` 路径外，额外将这些主机视为模型专用 OpenAI 兼容端点。 |
| `GOOGLE_OAUTH_CLIENT_ID` | 使用 Google 时 | Google Web Application OAuth Client ID。 |
| `GOOGLE_OAUTH_CLIENT_SECRET` | 使用 Google 时 | Google OAuth Client Secret。 |
| `AUTH_EMAIL_WEBHOOK_URL` | 使用邮件时 | 发送验证及密码重置邮件的 HTTPS 接口。 |
| `AUTH_EMAIL_WEBHOOK_SECRET` | 使用邮件时 | 发送给邮件中继的认证 Secret。 |
| `AUTH_REQUIRE_EMAIL_VERIFICATION` | 可选 | 生产邮件配置完成后设为 `true`。 |
| `DASHLOOM_DEFAULT_LOCALE` | 可选 | 登录、找回邮件、导航和产品页面使用的部署级语言。可设为 `en`（默认）或 `zh-CN`。Community 不提供应用内语言切换。 |
| `DASHLOOM_DATABASE` | Node.js 部署 | 在构建和运行时选择 `d1` 或 `supabase`。 |
| `CLOUDFLARE_ACCOUNT_ID` | Node.js + D1 | 应用 D1 数据库所属的 Cloudflare Account。 |
| `CLOUDFLARE_D1_DATABASE_ID` | Node.js + D1 | 目标应用 D1 数据库的 UUID。 |
| `CLOUDFLARE_D1_API_TOKEN` | Node.js + D1 | 参数化 Remote D1 适配器使用的专用服务端 Token。 |
| `SUPABASE_DATABASE_URL` | Supabase 存储 | 仅服务端使用的 PostgreSQL 直连或 Transaction Pooler 地址。 |
| `SUPABASE_DATABASE_POOL_SIZE` | 可选 | 每个实例的 PostgreSQL 连接上限，范围 1–20，默认 5。 |
| `SUPABASE_DATABASE_SSL` | 可选 | 默认保持 TLS。仅可信本地或自托管 PostgreSQL 环境可设为 `disable`。 |

连接器和模型 Key 通过认证后的产品表单录入。不要把它们写入公开环境变量或提交到仓库。

</details>

<details>
<summary>查看系统架构、数据归属和定时任务</summary>

```text
产品界面
   │
   ▼
认证服务端路由 ──► 工作区、产品权限与 SSRF 校验
   │
   ├──► Provider 适配器 ──► D1 或 Supabase PostgreSQL 标准化证据
   ├──► 数据库侧 SQL 窗口/CTE 汇总 ──► 确定性指标、目标、健康度与信号雷达
   ├──► BYOK Agent 编排（含受控 inspect_breakdown） ──► 带证据引用的发现与行动
   └──► 相互隔离的定时任务（reports、sync、action_outcomes、growth_missions）
```

- 应用使用 TypeScript、React、Tailwind CSS 和 Drizzle ORM。Better Auth 管理会话、验证和密码恢复。
- 工作区拥有产品、连接器、标准化指标、报告、计划、摄取 Key 和审计事件。
- Provider 和模型凭证在服务端加密（支持通过 `CREDENTIALS_ENCRYPTION_KEY_PREVIOUS` 零停机轮换密钥），且不会进入可迁移导出。
- 周期指标汇总（`sum`、`average`、`latest`）直接在 D1 或 Supabase PostgreSQL 查询侧完成，所有外部连接器与 AI 请求均经过标准化 SSRF 防护校验。
- 服务器在返回数据之前核对工作空间成员资格和产品范围。

完整边界和数据所有权说明见[架构文档](docs/architecture.zh-CN.md)。

</details>

<details>
<summary>排查登录、数据源和报告问题</summary>

| 问题 | 建议检查 |
| --- | --- |
| 找不到 `DB` Binding | 确认 `wrangler.jsonc` 中的 D1 Binding 名为 `DB`，然后重启开发服务。 |
| 认证配置错误 | 确认 `BETTER_AUTH_SECRET` 至少 32 个字符，且 `BETTER_AUTH_URL` 与当前 Origin 一致。 |
| 无法保存 Provider 凭证或密钥轮换后解密失败 | 配置至少 32 字符且独立的 `CREDENTIALS_ENCRYPTION_KEY`。执行无停机密钥轮换时，在 `CREDENTIALS_ENCRYPTION_KEY_PREVIOUS` 中保留旧密钥。 |
| OpenAI 兼容端点探测失败 | 路径符合 `/*-openai` 规则的端点会自动识别。若自定义模型专用端点需要按单模型端点模式处理，可在 `OPENAI_MODEL_ENDPOINT_HOSTS` 中加入对应主机名。 |
| Agent 未就绪 | 连接 BYOK 模型，并确认当前产品有与该专家匹配的近期指标。 |
| 信号雷达为空 | 至少采集两个可比较周期。变化幅度未超过阈值时，列表可能为空。 |
| Node.js 上的 Remote D1 不可用 | 确认 Account ID、数据库 UUID 和专用 API Token 属于同一个目标数据库。 |
| Supabase 无法连接 | 确保连接 URL 只存在于服务端。Serverless 平台优先使用 Transaction Pooler，并核对每实例连接池上限。 |
| 定时任务没有运行 | 确认 Worker Cron 已部署，或配置 Node.js 平台调度器调用受保护的维护与报告接口。 |

</details>

## 延伸文档

| 任务 | 指南 |
| --- | --- |
| 配置工作空间 | [首次同步](docs/first-value-path.zh-CN.md) · [数据覆盖](docs/product-data-coverage.zh-CN.md) · [产品目标](docs/product-goals.zh-CN.md) · [团队与数据导出](docs/teams-and-data-control.zh-CN.md) |
| 核对分析报告 | [Agent 对话](docs/agent-conversations.zh-CN.md) · [受控查询](docs/agent-investigation.zh-CN.md) · [信号雷达](docs/agent-signal-radar.zh-CN.md) · [管理简报](docs/agent-executive-briefs.zh-CN.md) · [运行记录](docs/agent-task-center.zh-CN.md) |
| 管理数据接入 | [连接器账号](docs/connector-account-lifecycle.zh-CN.md) · [Connector Worker](examples/cloudflare-connector-worker/README.zh-CN.md) · [全部接入指南](docs/) |
| 开发扩展 | [连接器 SDK](docs/connector-sdk.zh-CN.md) · [Agent Skill SDK](docs/agent-skill-sdk.zh-CN.md) · [社区审核](docs/community-extension-submissions.zh-CN.md) · [参与贡献](CONTRIBUTING.md) |

Agent 对话支持一次上传最多四张 PNG、JPEG 或 WebP 截图。还可以在[模型质量评估](docs/agent-quality-lab.zh-CN.md)里，用同一份数据比较不同模型的分析结果。

## 完整验证

GitHub Actions 在 Node.js 24 上执行完整检查，在 Node.js 22 上运行兼容性测试。Node.js 22 任务还会启动 PostgreSQL 15，实测 Supabase 查询。

<details>
<summary>查看本地检查与构建命令</summary>

```bash
npm run format:check
npm run typecheck
npm run typecheck:supabase
npm run lint
npm test
npm run eval:agent
npm run validate:extensions
npm run validate:connector-worker
npm run build
npm run build:supabase
```

CI 还会通过 `npm run db:generate` 与 `npm run db:generate:supabase` 检查已提交的 Drizzle 迁移文件是否一致。

</details>

## 安全建议

- 始终使用最小权限 Provider 凭证，利用 `CREDENTIALS_ENCRYPTION_KEY_PREVIOUS` 实施零停机密钥轮换，切勿将凭证写入 `NEXT_PUBLIC_*` 或可迁移导出。
- 外部连接器与 BYOK 模型请求内置 SSRF 防护，会拦截内网及保留 IPv4、IPv4 映射 IPv6、NAT64、ULA、链路本地和私网 DNS 目标，并在发起 BYOK 请求前再次校验 Base URL。
- 定时 Cron 接口采用恒定时间 SHA-256 Bearer 校验，Google OAuth 回调强制校验当前会话用户与 State 归属一致，D1 只读查询禁止执行 `WITH RECURSIVE` CTE。
- 确保 OAuth Callback 使用已配置 Origin。执行 Agent 建议前核对引用证据，不要在导入指标中包含凭证、个人数据或无边界的原始事件载荷。

[私下报告安全问题](SECURITY.md)

## 许可证

[MIT](LICENSE)
