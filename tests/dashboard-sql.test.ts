import postgres from 'postgres';
import { drizzle as postgresDrizzle } from 'drizzle-orm/postgres-js';
import * as pgSchema from '../db/schema.pg.ts';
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
import { evaluateProductGoals } from '../lib/product-goals.ts';
import { dateOffset, seriesFor } from '../lib/dashboard-series.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);

function dashboardModule(db: unknown, pg = false) {
  // Execute production Drizzle queries with the Worker binding replaced by SQLite.
  function load(path: string): unknown {
    const output = transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }).outputText;
    const exports = {};
    new Function('require', 'exports', output)((name: string) => {
      if (name === '@/db') return { getDb: () => db };
      if (name === '@/db/schema') return pg ? pgSchema : schema;
      if (pg && name === '@/db/dialect') return load(resolve(root, 'db/dialect.pg.ts'));
      if (name.startsWith('@/') || name.startsWith('.')) {
        const local = name.startsWith('@/') ? resolve(root, name.slice(2)) : resolve(dirname(path), name);
        return load(local.endsWith('.ts') ? local : local + '.ts');
      }
      return require(name);
    }, exports);
    return exports;
  }
  return load(resolve(root, 'lib/dashboard-data.ts')) as typeof import('../lib/dashboard-data');
}

function fixture() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = OFF');
  for (const file of readdirSync(resolve(root, 'drizzle'))
    .filter((file) => file.endsWith('.sql'))
    .sort())
    sqlite.exec(readFileSync(resolve(root, 'drizzle', file), 'utf8'));
  sqlite.exec(`PRAGMA foreign_keys = OFF; INSERT INTO products (id,workspace_id,name,slug,status) VALUES
    ('a','ws','Alpha','alpha','active'), ('b','ws','Beta','beta','active'),
    ('old','ws','Archived','archived','archived'), ('other','elsewhere','Other','other','active')`);
  const sizes: number[] = [];
  function prepare(query: string, args: SQLInputValue[] = []) {
    return {
      bind: (...values: SQLInputValue[]) => prepare(query, values),
      raw: async () => {
        const statement = sqlite.prepare(query);
        const rows = statement.all(...args).map((row) => Object.values(row));
        sizes.push(rows.length);
        return rows;
      },
    };
  }
  const db = drizzle({ prepare } as unknown as D1Database, { schema });
  const data = dashboardModule(db);
  const insert = sqlite.prepare(
    'INSERT INTO metric_points (workspace_id,product_id,source,metric,metric_date,value,dimensions_json,collected_at) VALUES (?,?,?,?,?,?,?,?)',
  );
  function add(
    metric: string,
    value: number,
    offset = 0,
    dimensions = '{}',
    product = 'a',
    source = 'import',
    at = '12:00',
  ) {
    insert.run(
      product === 'other' ? 'elsewhere' : 'ws',
      product,
      source,
      metric,
      dateOffset(offset),
      value,
      dimensions,
      dateOffset(offset) + 'T' + at + ':00Z',
    );
  }
  return { sqlite, sizes, data, add };
}

test('dashboard includes more than 30,000 samples, the previous period and quiet products', async (t) => {
  const { sqlite, sizes, data, add } = fixture();
  t.after(() => sqlite.close());
  sqlite
    .prepare(
      `WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<35001)
    INSERT INTO metric_points(workspace_id,product_id,source,metric,metric_date,value,dimensions_json)
    SELECT 'ws','a','import','clicks',?,1,json_object('n',n) FROM seq`,
    )
    .run(dateOffset(0));
  add('clicks', 55, -7);
  add('clicks', 9, -3, '{}', 'b');
  for (const product of ['other', 'old']) add('clicks', 999, 0, '{}', product);
  add('clicks', 999, 1);
  add('clicks', 999, -14);
  add('page_clicks', 999);
  const { points } = await data.loadDashboardData('ws', 14);
  const series = seriesFor(points, 7);
  assert.deepEqual(
    series.map((row) => [row.productId, row.metric, row.current, row.previous]),
    [
      ['a', 'clicks', 35001, 55],
      ['b', 'clicks', 9, null],
    ],
  );
  assert.equal(points.length, 3);
  assert.ok(Math.max(...sizes) <= 3);
  const window = { start: dateOffset(-13), split: dateOffset(-6), end: dateOffset(0) };
  const summary = await data.loadDashboardSummary('ws', undefined, ['clicks'], window, 'clicks');
  // The overview includes archived products unless a saved view scopes it to one product.
  assert.equal(data.countSamples(summary, window.split), 35003);
  assert.equal(summary.find((point) => point.productId === 'old')?.value, 999);
  assert.equal(data.countSamples(await data.loadHealthPoints('ws')), 35005);
  assert.deepEqual(await data.loadGoalPoints('ws'), []);
  sqlite.exec(
    `INSERT INTO product_goals(id,workspace_id,product_id,name,metric,target_value,created_by_user_id) VALUES ('g','ws','a','Clicks','clicks',100,'owner')`,
  );
  const goals = await data.loadGoalPoints('ws');
  assert.equal(data.countSamples(goals), 35003);
  assert.equal(goals.find((point) => point.metricDate === window.end)?.value, 35001);
  assert.equal((await data.loadDashboardData('ws', 14, 'b')).points.length, 1);
  assert.equal((await data.loadDashboardData('ws', 14, 'old', true)).points.length, 1);
  assert.equal((await data.loadDashboardData('ws', 14, 'other', true)).points.length, 0);
});

test('daily averages retain sample weights and snapshots follow collection time then id', async (t) => {
  const { sqlite, data, add } = fixture();
  t.after(() => sqlite.close());
  add('ctr', 0.1, -1);
  add('ctr', 0.3, -1, '{"n":1}');
  add('ctr', 0.8);
  add('mrr', 120, 0, '{"currency":"USD"}', 'a', 'import', '17:00');
  add('mrr', 110, 0, '{"currency":"usd"}', 'a', 'import', '10:00');
  add('mrr', 130, 0, '{"currency":"usd","n":3}', 'a', 'import', '17:00');
  add('mrr', 80, 0, '{"currency":"EUR"}');
  add('mrr', 10, 0, '{');
  const { points } = await data.loadDashboardData('ws', 14);
  const rows = seriesFor(points, 7);
  const ctr = rows.find((row) => row.metric === 'ctr')!;
  assert.ok(Math.abs(ctr.current - 0.4) < 1e-9);
  assert.deepEqual(
    ctr.values.map((p) => p.value),
    [0.2, 0.8],
  );
  assert.deepEqual(
    rows.filter((row) => row.metric === 'mrr').map((row) => [row.currency, row.current]),
    [
      ['USD', 130],
      ['EUR', 80],
      [null, 10],
    ],
  );
  assert.equal(points.length, 5);
  add('mrr', 105, 0, '{"currency":"usd"}', 'a', 'zzz', '10:30');
  add('mrr', 145, 0, '{"currency":"usd"}', 'a', 'aaa', '17:00');
  const [result] = evaluateProductGoals(
    [
      {
        id: 'goal',
        productId: 'a',
        productName: 'Alpha',
        name: 'MRR',
        metric: 'mrr',
        currency: 'usd',
        source: null,
        direction: 'at_least',
        period: 'monthly',
        targetValue: 120,
      },
    ],
    await data.loadGoalPoints('ws', true),
    dateOffset(0),
  );
  assert.equal(result.currentValue, 145);
});

test('the cursor walks every group across page boundaries', async (t) => {
  const { sqlite, data, sizes } = fixture();
  t.after(() => sqlite.close());
  sqlite
    .prepare(
      `WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<4200)
    INSERT INTO metric_points(workspace_id,product_id,source,metric,metric_date,value)
    SELECT 'ws','a','import','m'||n,?,n FROM seq`,
    )
    .run(dateOffset(0));
  const { points } = await data.loadDashboardData('ws', 14);
  assert.equal(points.length, 4200);
  assert.equal(new Set(points.map((point) => point.metric)).size, 4200);
  assert.ok(Math.max(...sizes) < points.length);
});

if (process.env.DASHLOOM_TEST_PG_PORT) {
  test('PostgreSQL aggregates the complete window and normalizes currencies', async (t) => {
    const client = postgres({
      host: '127.0.0.1',
      port: Number(process.env.DASHLOOM_TEST_PG_PORT),
      username: 'postgres',
      database: 'postgres',
      password: 'dashboard-test',
      max: 1,
    });
    t.after(() => client.end());
    await client`create temporary table products(id text, workspace_id text,name text,status text,domain text,category text)`;
    await client`create temporary table metric_points(id serial, workspace_id text, product_id text,source text,metric text,metric_date text,value double precision,dimensions_json text,collected_at text default now()::text)`;
    await client`insert into products values ('a','ws','Alpha','active')`;
    await client`insert into metric_points(workspace_id, product_id,source,metric,metric_date,value,dimensions_json)
      select 'ws','a','import','clicks',${dateOffset(0)},1,'{"currency":"USD"}' from generate_series(1,35001)`;
    const data = dashboardModule(postgresDrizzle(client), true);
    const { points } = await data.loadDashboardData('ws', 14);
    assert.equal(points.length, 1);
    assert.equal(points[0].currency, 'usd');
    assert.equal(points[0].value, 35001);
    assert.equal(data.countSamples(points), 35001);
  });
}
