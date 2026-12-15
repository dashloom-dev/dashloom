# Dashloom Community

English · [简体中文](README.zh-CN.md)

[![Latest release](https://img.shields.io/github/v/release/dashloom-dev/dashloom?style=flat-square&color=136f58)](https://github.com/dashloom-dev/dashloom/releases/latest)
[![CI](https://github.com/dashloom-dev/dashloom/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/dashloom-dev/dashloom/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-136f58?style=flat-square)](LICENSE)
[![Node.js 22.13 or higher](https://img.shields.io/badge/Node.js-22.13%2B-276749?style=flat-square)](package.json)

**One self-hosted dashboard for all your products.** Compare revenue, traffic, search performance and infrastructure across products. Trace a change back to its source, then decide what to investigate.

[Run locally](#local-installation) · [Try four rows of data](#first-use-tutorial) · [Product tour](#product-tour) · [Deploy](#deployment) · [Documentation](#documentation) · [Dashloom Cloud](https://dashloom.dev/)

![Community data dashboard with 35,010 observations, six metrics and a 30-day revenue comparison for three products](docs/images/readme/dashboard-en.png)

*Captured from Community v0.7.3 running locally. The products, accounts and metrics in this guide are fictional. A new workspace starts empty.*

## What you can learn from one dashboard

In this example, the portfolio earned **$14,994.60 over 30 days**, up 9.7%. Atlas Notes contributed $7,744. A closer look at the last two complete 7-day periods shows a different story for Folio Kit. Its search clicks fell 28.6% and revenue fell 22.7%. [See the two comparisons](#investigate-a-change) before deciding what to check next.

- **Start with the numbers.** Browse dashboards, compare periods, set goals and review changes without a model key.
- **Choose what to share.** Your database stores metrics, credentials and reports. For AI reports, Dashloom sends the question and selected evidence to the OpenAI-compatible provider you configure. You supply the key.
- **Run independently.** Community includes the application, database schema, connectors and scheduler. It runs without a Dashloom Cloud account or subscription.

### What's new in v0.7.3

The Chinese dashboard now waits for each page to finish hydrating before translating dynamic content. Sync and report times use a consistent initial value, then switch to your browser’s time zone. This fixes React error #418 on reload.

The dashboard follows your system’s light or dark appearance. Chart labels, lines and legends use matching theme colors. All screenshots below show light mode.

Upgrading from v0.7.2 requires no migration or backfill. [Release notes](docs/releases/v0.7.3.md) · [All releases](https://github.com/dashloom-dev/dashloom/releases)

### How large datasets are counted

Dashboards, charts and product data now include all matching observations in both comparison windows, even beyond 30,000 rows. D1 and PostgreSQL aggregate the data first. Dashloom reads the resulting groups in pages of 4,096. The point count still shows the number of original observations.

Product health and goal progress also use complete rolling windows. Daily averages retain their sample weights. When snapshots share a date, collection time and then record ID determine which one wins.

Saved reports keep their original snapshots.

## Local installation

Use **Node.js 22.13+** and **npm 10+**. The local path runs Cloudflare D1 on your machine. Wrangler is included in the development dependencies.

### 1. Install the locked dependencies

```bash
git clone https://github.com/dashloom-dev/dashloom.git
cd dashloom
npm ci
```

### 2. Configure local authentication

Create `.dev.vars` in the repository root. Run the following command **twice** to generate two independent values, then replace both placeholders.

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

```dotenv
BETTER_AUTH_SECRET=replace-with-first-generated-value
CREDENTIALS_ENCRYPTION_KEY=replace-with-second-generated-value
BETTER_AUTH_URL=http://localhost:3000
AUTH_REQUIRE_EMAIL_VERIFICATION=false
DASHLOOM_DEFAULT_LOCALE=en
```

Set `DASHLOOM_DEFAULT_LOCALE=zh-CN` for Simplified Chinese. This is a deployment-wide interface locale. See [.dev.vars.example](.dev.vars.example) for optional OAuth, email and cron settings. Keep `.dev.vars` out of Git.

### 3. Initialize D1 and start the app

```bash
npm run db:migrate:local
npm run db:status:local
npm run dev
```

Open [localhost:3000](http://localhost:3000) and create an account. Dashloom creates your workspace at signup. The local D1 commands use the `dashloom-d1` name from `wrangler.jsonc` and store data under `.wrangler/`.

## First-use tutorial

Try a week-over-week comparison without connecting a provider.

1. Open **Products → Add product** and create `Orders Demo`.
2. Run this command in a terminal. It prints four rows dated relative to today in UTC.

   ```bash
   node -e "for (const [days, orders] of [[9,38],[8,42],[2,48],[1,52]]) console.log(new Date(Date.now()-days*86400000).toISOString().slice(0,10)+',orders,'+orders)"
   ```

3. Go to **Data → Data sources → Custom & calculated → Open ingestion**. Select `Orders Demo`, keep the source set to **Custom**, paste the four output lines without a header and click **Import metrics**.
4. Open **Data → Charts**. Choose `Orders Demo`, **Orders** and **7 days**, then click **Apply filters**.

You should see **100 orders, up 25%**. The two current observations add up to 100 (48 + 52). The previous two add up to 80 (38 + 42). If the numbers differ, check the product and time range first.

## Product tour

### Compare products over the same dates

Use **Data → Charts** to compare daily values. Select one product to compare sources. Revenue in USD and EUR appears as separate choices. Here the three products earned **$14.09K in 28 days**. The dashboard above covers 30 days.

![Charts filtered to 28 days of USD revenue, with separate lines for Atlas Notes, Folio Kit and Tideboard](docs/images/readme/charts-en.png)

| View | Available windows | Use it for |
| --- | --- | --- |
| Overview | 30 days | Check the latest data date, point count and headline metrics |
| Data dashboard | 7, 30 or 90 days | Rank products and inspect trends ending on the latest available data date |
| By product and Charts | 7, 28 or 90 days | Inspect daily values and compare products or sources through today |
| Notable changes | Two complete 7-day periods | Review changes without a partial day distorting the comparison |

<details>
<summary>View the workspace overview and saved dashboard options</summary>

![Overview with three active products, the latest observation date and six period comparisons](docs/images/readme/overview-en.png)

Choose **Indie Hacker**, **SaaS Revenue**, **SEO Growth**, **Infrastructure Ops** or **Agency Client**. Save a product scope and preferred metrics in **Settings → Views**. The overview follows the default Indie Hacker view. [Dashboard guide](docs/dashboard-views.md)

</details>

### Investigate a change

Open **AI reports → Notable changes**. Signal Radar compares complete periods before any model runs. In this example, Folio Kit fell from 946 to 675 search clicks while Stripe revenue went from $1,040.80 to $804.33. Before attributing lost revenue to search, check which landing pages lost clicks and whether paid conversions fell on those pages.

![Two Folio Kit signals showing a 28.6% drop in Search Console clicks and a 22.7% drop in Stripe revenue](docs/images/readme/signal-radar-en.png)

For a report, add your provider in **Settings → AI providers**. Under **AI reports → Create report**, select the product and a specialist. Try asking this question.

> Which pages account for the largest drop in Folio Kit clicks? Cite the dates and metrics, and tell me what data is missing to connect the drop to revenue.

The Agent can inspect imported query and page breakdowns in up to two read-only rounds. It streams the answer and saves the evidence used. Review citations, turn a finding into an [open task](docs/agent-action-center.md) and track [follow-ups](docs/agent-growth-missions.md).

### Connect your own data

Add a product for each app or client. In **Data → Data sources**, authorize a provider, map a resource to the product and run a sync. Check **Products → All products** for a recent data date and a nonzero point count.

| Data | Supported sources |
| --- | --- |
| Traffic and search | [Google Analytics and Search Console](docs/google-cloud-setup.md), [Bing Webmaster](docs/bing-webmaster-setup.md) |
| Revenue | [Stripe](docs/stripe-revenue-setup.md), [Lemon Squeezy](docs/lemon-squeezy-setup.md), [Creem](docs/creem-setup.md), [Polar](docs/polar-setup.md), [Paddle](docs/paddle-setup.md) |
| Infrastructure and delivery | Cloudflare Workers/R2/Pages/Queues, [GitHub](docs/github-setup.md), [Vercel](docs/vercel-setup.md) |
| Business metrics | [Read-only D1 queries](docs/d1-business-metrics.md), [Custom REST](docs/custom-rest-setup.md), [calculated metrics](docs/calculated-metrics.md), manual import and the [TypeScript SDK](sdk/typescript/README.md) |

<details>
<summary>See the data source catalog and per-product coverage</summary>

![Data sources organized by purpose, with setup guides and connection status](docs/images/readme/sources-en.png)

![Product list and coverage cards showing connected sources, stored observations and the latest data date](docs/images/readme/products-en.png)

</details>

## Deployment

For a new deployment, use a fresh Community database. Keep it separate from Dashloom Cloud and pre-release databases. Hosting the application on a platform grants no access to that platform's metrics. Authorize each connector separately.

| Hosting guide | Runtime | Application database |
| --- | --- | --- |
| [Cloudflare Workers](docs/deployment-cloudflare.md) | Vinext | Native D1 binding named `DB` |
| [Vercel or AWS](docs/deployment-next.md) | Next.js on Node.js | Remote D1 or [Supabase PostgreSQL](docs/supabase-setup.md) |

On Cloudflare, keep the existing `database_name` if you customized it. The Worker cron runs every 15 minutes. On Node.js, schedule the authenticated maintenance and report endpoints. Verify migrations against the intended database before directing traffic to a new deployment.

[Automatic sync](docs/automatic-sync-and-retention.md) · [Scheduled reports](docs/automated-reports.md) · [Backup and recovery](docs/backup-and-recovery.md)

<details>
<summary>Environment reference for Workers, Remote D1 and Supabase</summary>

| Variable | Required | Purpose |
| --- | --- | --- |
| `BETTER_AUTH_SECRET` | Yes | Signs authentication state. Minimum 32 characters. |
| `BETTER_AUTH_URL` | Yes | Canonical application origin used by Better Auth. |
| `CREDENTIALS_ENCRYPTION_KEY` | Yes | Encrypts connector and BYOK credentials server-side. |
| `CREDENTIALS_ENCRYPTION_KEY_PREVIOUS` | Optional | Comma-separated previous encryption keys (each >= 32 characters) for zero-downtime credential key rotation. |
| `REPORT_CRON_SECRET` | Recommended | Protects manual cron endpoints via constant-time Bearer verification. Use a separate random value. |
| `OPENAI_MODEL_ENDPOINT_HOSTS` | Optional | Comma-separated hostnames treated as model-specific OpenAI-compatible endpoints in addition to automatic `/*-openai` path detection. |
| `GOOGLE_OAUTH_CLIENT_ID` | For Google | Google Web Application OAuth client ID. |
| `GOOGLE_OAUTH_CLIENT_SECRET` | For Google | Google OAuth client secret. |
| `AUTH_EMAIL_WEBHOOK_URL` | For email delivery | HTTPS endpoint for verification and password-reset mail. |
| `AUTH_EMAIL_WEBHOOK_SECRET` | For email delivery | Authentication secret sent to the email relay. |
| `AUTH_REQUIRE_EMAIL_VERIFICATION` | Optional | Set to `true` when production email delivery is configured. |
| `DASHLOOM_DEFAULT_LOCALE` | Optional | Deployment-wide locale for authentication, recovery emails, navigation, and product pages. Use `en` (default) or `zh-CN`. Community does not expose an in-app language switch. |
| `DASHLOOM_DATABASE` | Node deployment | Selects `d1` or `supabase` at build and runtime. |
| `CLOUDFLARE_ACCOUNT_ID` | Node + D1 | Cloudflare account that owns the application D1 database. |
| `CLOUDFLARE_D1_DATABASE_ID` | Node + D1 | UUID of the intended application D1 database. |
| `CLOUDFLARE_D1_API_TOKEN` | Node + D1 | Dedicated server-only token used by the parameterized Remote D1 adapter. |
| `SUPABASE_DATABASE_URL` | Supabase storage | Server-only PostgreSQL connection or transaction-pooler URL. |
| `SUPABASE_DATABASE_POOL_SIZE` | Optional | Per-instance PostgreSQL connection cap from 1 to 20. Defaults to 5. |
| `SUPABASE_DATABASE_SSL` | Optional | Keep TLS required. Use `disable` only for a trusted local or self-hosted PostgreSQL environment. |

Connector and model keys are entered through authenticated product forms. Do not put them in public environment variables or commit them to the repository.

</details>

<details>
<summary>Architecture, data ownership and scheduled jobs</summary>

```text
Product UI
    │
    ▼
Authenticated server routes ──► workspace, product & SSRF validation
    │
    ├──► provider adapters ──► normalized evidence in D1 or Supabase PostgreSQL
    ├──► SQL-side window/CTE rollups ──► deterministic metrics, goals, health, Signal Radar
    ├──► BYOK Agent orchestration (+ bounded inspect_breakdown) ──► cited findings & actions
    └──► isolated cron jobs (reports, sync, action_outcomes, growth_missions)
```

- The TypeScript application uses React, Tailwind CSS and Drizzle ORM. Better Auth handles sessions, verification and password recovery.
- Workspaces own products, connectors, normalized metrics, reports, schedules, ingestion keys, and audit events.
- Provider and model credentials are encrypted server-side (with zero-downtime key rotation via `CREDENTIALS_ENCRYPTION_KEY_PREVIOUS`) and never included in portable exports.
- Period rollups (`sum`, `average`, `latest`) execute inside D1 or Supabase PostgreSQL queries before Agent reasoning, and all outbound connector/AI requests enforce normalized SSRF validation.
- The server checks workspace membership and product scope before returning data.

See [the architecture guide](docs/architecture.md) for the complete boundary and data-ownership model.

</details>

<details>
<summary>Troubleshooting authentication, data sources and reports</summary>

| Symptom | What to check |
| --- | --- |
| `DB` binding is unavailable | Confirm the D1 binding in `wrangler.jsonc` is named `DB`, then restart the development server. |
| Authentication configuration error | Ensure `BETTER_AUTH_SECRET` is at least 32 characters and `BETTER_AUTH_URL` matches the current origin. |
| Provider credentials cannot be saved or fail after rotation | Configure a separate `CREDENTIALS_ENCRYPTION_KEY` of at least 32 characters. When rotating keys without downtime, keep the previous key(s) in `CREDENTIALS_ENCRYPTION_KEY_PREVIOUS`. |
| OpenAI-compatible model endpoint fails compatibility probing | Endpoints using a `/*-openai` path are detected automatically. Add custom hostnames via `OPENAI_MODEL_ENDPOINT_HOSTS` if your provider expects model-scoped endpoint behavior. |
| Agent is not ready | Connect a BYOK model and verify that the selected product has recent metrics matching that specialist. |
| Signal Radar is empty | Collect two comparable periods of evidence. Changes below the threshold do not appear here. |
| Remote D1 is unavailable on Node.js | Verify the account ID, database UUID, and dedicated API token belong to the same intended database. |
| Supabase cannot connect | Keep the connection URL server-only, prefer the transaction pooler on serverless platforms, and verify the per-instance pool cap. |
| Scheduled work does not run | Confirm the Worker cron is deployed, or configure the Node.js platform scheduler to call the authenticated maintenance and report endpoints. |

</details>

## Documentation

| Task | Guides |
| --- | --- |
| Configure a workspace | [First sync](docs/first-value-path.md) · [Data coverage](docs/product-data-coverage.md) · [Goals](docs/product-goals.md) · [Teams and exports](docs/teams-and-data-control.md) |
| Review reports | [Agent conversations](docs/agent-conversations.md) · [Signal Radar](docs/agent-signal-radar.md) · [Executive briefs](docs/agent-executive-briefs.md) · [Report runs](docs/agent-task-center.md) |
| Manage integrations | [Connector accounts](docs/connector-account-lifecycle.md) · [Connector Worker](examples/cloudflare-connector-worker/README.md) · [All setup guides](docs/) |
| Extend Dashloom | [Connector SDK](docs/connector-sdk.md) · [Agent Skill SDK](docs/agent-skill-sdk.md) · [Community review](docs/community-extension-submissions.md) · [Contributing](CONTRIBUTING.md) |

Agent conversations accept up to four PNG, JPEG or WebP screenshots. You can compare model results on the same evidence in [Model quality](docs/agent-quality-lab.md).

## Validation

GitHub Actions runs the full checks on Node.js 24 and the test suite on Node.js 22. The Node.js 22 job also starts PostgreSQL 15 to test the Supabase query path.

<details>
<summary>Run the local checks and builds</summary>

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

CI also verifies that generated Drizzle migrations are up to date with `npm run db:generate` and `npm run db:generate:supabase`.

</details>

## Security

- Use least-privilege provider credentials, rotate secrets without downtime via `CREDENTIALS_ENCRYPTION_KEY_PREVIOUS`, and never expose credentials in `NEXT_PUBLIC_*` variables or portable exports.
- Outbound connector and BYOK model requests enforce SSRF validation blocking private/reserved IPv4, IPv4-mapped IPv6, NAT64, ULA, link-local, and private DNS targets, with pre-request BYOK base URL revalidation.
- Scheduled cron endpoints verify Bearer tokens with constant-time SHA-256 comparison, Google OAuth callbacks bind the active session user to the OAuth state owner, and read-only D1 queries reject `WITH RECURSIVE` CTEs.
- Keep OAuth callbacks on the configured origin, review generated Agent findings against their cited evidence before acting on them, and never import credentials, personal data, or unbounded raw event payloads.

[Report a security issue privately](SECURITY.md)

## License

[MIT](LICENSE)
