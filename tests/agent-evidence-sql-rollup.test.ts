import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { drizzle } from 'drizzle-orm/d1';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';
import * as schema from '../db/schema.ts';
import * as dialect from '../db/dialect.ts';
import { encryptSecretWithKey } from '../lib/crypto-core.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const ENCRYPTION_KEY = 'agent-sql-rollup-test-encryption-key!!';

function createAgentFixture(network: typeof fetch = fetch) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = OFF');
  for (const name of readdirSync(resolve(root, 'drizzle'))
    .filter((file) => file.endsWith('.sql'))
    .sort()) {
    sqlite.exec(readFileSync(resolve(root, 'drizzle', name), 'utf8'));
  }

  function prepare(query: string, args: SQLInputValue[] = []) {
    return {
      bind: (...values: SQLInputValue[]) => prepare(query, values),
      run: async () => ({ success: true, results: [], meta: sqlite.prepare(query).run(...args) }),
      all: async () => ({ success: true, results: sqlite.prepare(query).all(...args) }),
      raw: async () => {
        const statement = sqlite.prepare(query);
        statement.setReturnArrays(true);
        return statement.all(...args);
      },
    };
  }

  const client = {
    prepare,
    batch: async (statements: ReturnType<typeof prepare>[]) => {
      sqlite.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.all());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const db = drizzle(client as unknown as D1Database, { schema });

  const substitutes: Record<string, unknown> = {
    'cloudflare:workers': {
      env: { CREDENTIALS_ENCRYPTION_KEY: ENCRYPTION_KEY },
      waitUntil: (promise: Promise<unknown>) => promise,
    },
    '@/db': { getDb: () => db },
    '@/db/schema': schema,
    '@/db/dialect': dialect,
  };
  const cache = new Map<string, Record<string, unknown>>();
  function load(filePath: string): Record<string, unknown> {
    const absolute = resolve(root, filePath);
    if (cache.has(absolute)) return cache.get(absolute)!;
    const output = transpileModule(readFileSync(absolute, 'utf8'), {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }).outputText;
    const loaded = { exports: {} as Record<string, unknown> };
    cache.set(absolute, loaded.exports);
    const dependency = (name: string): unknown => {
      if (name in substitutes) return substitutes[name];
      const local = name.startsWith('@/')
        ? resolve(root, name.slice(2))
        : name.startsWith('.')
          ? resolve(dirname(absolute), name)
          : null;
      return local ? load(local.endsWith('.ts') ? local : `${local}.ts`) : require(name);
    };
    new Function('require', 'module', 'exports', 'fetch', output)(
      dependency,
      loaded,
      loaded.exports,
      network,
    );
    return loaded.exports;
  }

  const agent = load('lib/agent.ts') as unknown as typeof import('../lib/agent');
  sqlite.exec(
    "INSERT INTO workspaces (id,slug,name,owner_user_id,plan) VALUES ('ws','ws','Test','user','community')",
  );
  sqlite.exec(
    "INSERT INTO products (id,workspace_id,name,slug,domain,status) VALUES ('p1','ws','Alpha','alpha','alpha.example','active'),('p2','ws','Beta','beta','beta.example','active')",
  );
  return { sqlite, agent, close: () => sqlite.close() };
}

test('SQL-pushed buildEvidence accurately computes sum, average, latest, currency separation, breakdowns, and truncation', async () => {
  const fixture = createAgentFixture();
  try {
    const insert = fixture.sqlite.prepare(
      'INSERT INTO metric_points (workspace_id, product_id, source, metric, metric_date, value, dimensions_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    const frozenPeriods = {
      previous: { start: '2026-09-01', end: '2026-09-07' },
      current: { start: '2026-09-08', end: '2026-09-14' },
    };

    // sum metric: clicks
    insert.run('ws', 'p1', 'gsc', 'clicks', '2026-09-02', 10, '{}');
    insert.run('ws', 'p1', 'gsc', 'clicks', '2026-09-06', 30, '{}');
    insert.run('ws', 'p1', 'gsc', 'clicks', '2026-09-09', 50, '{}');
    insert.run('ws', 'p1', 'gsc', 'clicks', '2026-09-12', 30, '{}');

    // average metric: ctr
    insert.run('ws', 'p1', 'gsc', 'ctr', '2026-09-02', 0.1, '{}');
    insert.run('ws', 'p1', 'gsc', 'ctr', '2026-09-06', 0.3, '{}');
    insert.run('ws', 'p1', 'gsc', 'ctr', '2026-09-09', 0.4, '{}');
    insert.run('ws', 'p1', 'gsc', 'ctr', '2026-09-12', 0.2, '{}');

    // latest metric: mrr across two currencies + truncated flag
    insert.run('ws', 'p1', 'stripe', 'mrr', '2026-09-01', 900, '{"currency":"usd"}');
    insert.run('ws', 'p1', 'stripe', 'mrr', '2026-09-07', 1000, '{"currency":"usd"}');
    insert.run('ws', 'p1', 'stripe', 'mrr', '2026-09-08', 1100, '{"currency":"usd"}');
    insert.run('ws', 'p1', 'stripe', 'mrr', '2026-09-14', 1250, '{"currency":"usd","truncated":true}');
    insert.run('ws', 'p1', 'stripe', 'mrr', '2026-09-06', 200, '{"currency":"eur"}');
    insert.run('ws', 'p1', 'stripe', 'mrr', '2026-09-13', 260, '{"currency":"eur"}');

    // breakdown metric: query_clicks
    insert.run('ws', 'p2', 'gsc', 'query_clicks', '2026-09-05', 15, '{"query":"dashloom"}');
    insert.run('ws', 'p2', 'gsc', 'query_clicks', '2026-09-11', 45, '{"query":"dashloom"}');

    const evidence = await fixture.agent.buildEvidence(
      'ws',
      'portfolio_analyst',
      'chat',
      { mode: 'workspace', productId: null },
      undefined,
      frozenPeriods,
    );

    const clicks = evidence.series.find((s) => s.productId === 'p1' && s.metric === 'clicks' && !s.dimension);
    assert.equal(clicks?.previous, 40);
    assert.equal(clicks?.current, 80);
    assert.equal(clicks?.previousSamples, 2);
    assert.equal(clicks?.currentSamples, 2);
    assert.equal(clicks?.changePercent, 100);

    const ctr = evidence.series.find((s) => s.productId === 'p1' && s.metric === 'ctr' && !s.dimension);
    assert.ok(ctr && Math.abs(ctr.previous - 0.2) < 1e-9);
    assert.ok(ctr && Math.abs(ctr.current - 0.3) < 1e-9);

    const usdMrr = evidence.series.find(
      (s) => s.productId === 'p1' && s.metric === 'mrr' && s.currency === 'usd',
    );
    assert.equal(usdMrr?.previous, 1000);
    assert.equal(usdMrr?.current, 1250);
    assert.equal(usdMrr?.changePercent, 25);

    const eurMrr = evidence.series.find(
      (s) => s.productId === 'p1' && s.metric === 'mrr' && s.currency === 'eur',
    );
    assert.equal(eurMrr?.previous, 200);
    assert.equal(eurMrr?.current, 260);

    const queryClicks = evidence.series.find(
      (s) => s.productId === 'p2' && s.metric === 'query_clicks' && s.dimension?.label === 'dashloom',
    );
    assert.equal(queryClicks?.previous, 15);
    assert.equal(queryClicks?.current, 45);

    assert.equal(evidence.pointCount, 16);
    assert.equal(evidence.freshness, '2026-09-14');
    assert.equal(evidence.truncated.metrics, true);
  } finally {
    fixture.close();
  }
});

test('invokeAgentProvider revalidates baseUrl before issuing any outbound model call', async () => {
  let fetchCalls = 0;
  const trackingFetch: typeof fetch = async () => {
    fetchCalls += 1;
    return new Response('should never be called', { status: 500 });
  };
  const fixture = createAgentFixture(trackingFetch);
  try {
    const encryptedApiKey = await encryptSecretWithKey(
      'sk-test-123456',
      'ai-provider:ws:prov1',
      ENCRYPTION_KEY,
    );
    const provider = {
      id: 'prov1',
      workspaceId: 'ws',
      mode: 'byok' as const,
      provider: 'openai_compatible' as const,
      displayName: 'Unsafe Provider',
      baseUrl: 'https://[::ffff:169.254.169.254]/v1',
      model: 'gpt-5-mini',
      compatibilityJson: '{}',
      encryptedApiKey,
      status: 'connected' as const,
      lastCheckedAt: null,
      createdAt: '2026-09-01T00:00:00Z',
      updatedAt: '2026-09-01T00:00:00Z',
    };
    const evidence = {
      schemaVersion: 9,
      agentPreset: 'portfolio_analyst' as const,
      scope: { mode: 'workspace' as const, productId: null, productName: null },
      generatedAt: '2026-09-14T00:00:00Z',
      periods: {
        current: { start: '2026-09-08', end: '2026-09-14' },
        previous: { start: '2026-09-01', end: '2026-09-07' },
      },
      products: [{ id: 'p1', name: 'Alpha', domain: 'alpha.example' }],
      omittedAggregateProducts: [],
      omittedBreakdownProducts: [],
      series: [],
      crossSignals: [],
      seoOpportunities: null,
      anomalies: [],
      healthScores: [],
      goals: [],
      missions: [],
      competitors: [],
      competitorTrends: [],
      freshness: null,
      pointCount: 0,
      eligibleSeriesCount: 0,
      competitorPointCount: 0,
      truncated: { metrics: false, breakdowns: false, competitors: false },
    };

    await assert.rejects(
      () =>
        fixture.agent.invokeAgentProvider(
          'ws',
          provider,
          'Summarize revenue',
          'portfolio_analyst',
          evidence,
          [],
        ),
      /cannot target credentials, loopback, private, link-local, or reserved hosts/,
    );
    assert.equal(fetchCalls, 0);
  } finally {
    fixture.close();
  }
});
