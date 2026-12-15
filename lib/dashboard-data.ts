import { and, eq, gte, lte, exists, inArray, ne, notInArray, sql, type SQL } from 'drizzle-orm';
import { getDb } from '@/db';
import { dashboardCurrency } from '@/db/dialect';
import { finishRollup } from './metric-rollup';
import { metricPoints, products, productGoals } from '@/db/schema';
import { dateOffset } from './dashboard-series';
export * from './dashboard-series';
import { dashboardBreakdownMetrics } from './dashboard-summary';

export type DashboardProduct = {
  id: string;
  name: string;
  domain: string | null;
  category: string | null;
  status: 'active' | 'paused' | 'archived';
};

export async function loadDashboardData(
  workspaceId: string,
  days = 90,
  productId?: string,
  includeArchived = false,
) {
  const [productRows, points] = await Promise.all([
    getDb()
      .select({
        id: products.id,
        name: products.name,
        domain: products.domain,
        category: products.category,
        status: products.status,
      })
      .from(products)
      .where(eq(products.workspaceId, workspaceId))
      .orderBy(products.name),
    loadBuckets(
      workspaceId,
      { start: dateOffset(1 - days), split: dateOffset(1 - Math.ceil(days / 2)), end: dateOffset(0) },
      {
        bySource: true,
        daily: true,
        activeOnly: !includeArchived,
        scope: and(
          productId ? eq(metricPoints.productId, productId) : undefined,
          notInArray(metricPoints.metric, dashboardBreakdownMetrics),
        ),
      },
    ),
  ]);
  return { products: productRows, points };
}

type Window = { start: string; split: string; end: string };
type Options = { scope?: SQL; bySource?: boolean; daily?: true | string; activeOnly?: boolean };

function bucketQuery(
  workspaceId: string,
  window: Window,
  options: Options,
  currency: SQL<string>,
  after?: SQL,
) {
  const db = getDb();
  const p = metricPoints;
  const daily = options.daily === true ? sql`1=1` : options.daily ? eq(p.metric, options.daily) : sql`1=0`;
  const bucket = sql<string>`case when ${p.metricDate} < ${window.split} then 'previous' when ${daily} then ${p.metricDate} else 'current' end`;
  const base = db
    .select({
      productId: p.productId,
      metric: p.metric,
      source: (options.bySource ? sql<string>`${p.source}` : sql<string>`''`).as('bucket_source'),
      currency: currency.as('currency'),
      bucket: bucket.as('bucket'),
      metricDate: p.metricDate,
      collectedAt: p.collectedAt,
      id: p.id,
      value: p.value,
    })
    .from(p)
    .innerJoin(products, eq(products.id, p.productId))
    .where(
      and(
        eq(p.workspaceId, workspaceId),
        eq(products.workspaceId, workspaceId),
        options.activeOnly ? ne(products.status, 'archived') : undefined,
        gte(p.metricDate, window.start),
        lte(p.metricDate, window.end),
        options.scope,
      ),
    )
    .as('samples');
  // Match the cursor, ranking partition and GROUP BY exactly. All keys are non-null.
  const ranked = db
    .select({
      id: base.id,
      productId: base.productId,
      metric: base.metric,
      source: base.source,
      currency: base.currency,
      bucket: base.bucket,
      metricDate: base.metricDate,
      collectedAt: base.collectedAt,
      value: base.value,
      rank: sql<number>`row_number() over (partition by ${base.productId}, ${base.metric}, ${base.source}, ${base.currency}, ${base.bucket} order by ${base.metricDate} desc, ${base.collectedAt} desc, ${base.id} desc)`.as(
        'sample_rank',
      ),
    })
    .from(base)
    .where(after)
    .as('ranked');
  const keys = {
    productId: ranked.productId,
    metric: ranked.metric,
    source: ranked.source,
    currency: ranked.currency,
    bucket: ranked.bucket,
  };
  const groupKeys = Object.values(keys).map((key) => sql`${key}`);
  return db
    .select({
      ...keys,
      metricDate: sql<string>`max(${ranked.metricDate})`.as('latest_date'),
      collectedAt: sql<string>`max(${ranked.collectedAt})`.as('collected_at'),
      latestId: sql<number>`max(case when ${ranked.rank}=1 then ${ranked.id} end)`.as('latest_id'),
      sum: sql<number>`sum(${ranked.value})`.as('total'),
      count: sql<number>`count(*)`.as('samples'),
      latestValue: sql<number>`max(case when ${ranked.rank}=1 then ${ranked.value} end)`.as('latest_value'),
    })
    .from(ranked)
    .groupBy(...groupKeys)
    .orderBy(...groupKeys);
}

type Bucket = Awaited<ReturnType<typeof bucketQuery>>[number];

function asPoint(row: Bucket) {
  // PostgreSQL drivers may return count(*) as a string.
  const summary = {
    sum: Number(row.sum),
    count: Number(row.count),
    latestDate: row.metricDate,
    latestValue: Number(row.latestValue),
    latestId: Number(row.latestId),
  };
  return {
    productId: row.productId,
    metric: row.metric,
    source: row.source,
    metricDate: row.metricDate,
    collectedAt: row.collectedAt,
    currency: row.currency,
    dimensionsJson: row.currency ? JSON.stringify({ currency: row.currency }) : '{}',
    value: finishRollup(row.metric, summary),
    summary,
  };
}

async function loadBuckets(workspaceId: string, window: Window, options: Options) {
  const pageSize = 4096;
  const currency = await dashboardCurrency(metricPoints.dimensionsJson);
  const points: ReturnType<typeof asPoint>[] = [];
  let after: SQL | undefined;
  for (;;) {
    const rows = await bucketQuery(workspaceId, window, options, currency, after).limit(pageSize);
    for (const row of rows) points.push(asPoint(row));
    if (rows.length < pageSize) return points;
    const last = rows[rows.length - 1];
    after = sql`(product_id, metric, bucket_source, currency, bucket) > (${last.productId},${last.metric},${last.source},${last.currency},${last.bucket})`;
  }
}

export function countSamples(points: ReturnType<typeof asPoint>[], split = '') {
  return points.reduce((count, point) => count + (point.metricDate >= split ? point.summary.count : 0), 0);
}

export async function loadDashboardSummary(
  workspaceId: string,
  scope: SQL | undefined,
  metrics: string[],
  dates: Window | null,
  trendMetric?: string,
) {
  if (!dates || !metrics.length) return [];
  return loadBuckets(workspaceId, dates, {
    scope: and(scope, inArray(metricPoints.metric, metrics)),
    daily: trendMetric || undefined,
  });
}

export function loadHealthPoints(workspaceId: string) {
  return loadBuckets(
    workspaceId,
    { start: dateOffset(-13), split: dateOffset(-6), end: dateOffset(0) },
    { bySource: true },
  );
}

export async function loadGoalPoints(workspaceId: string, includeCatalog = false) {
  const start = dateOffset(-89);
  const points = await loadBuckets(
    workspaceId,
    { start, split: start, end: dateOffset(0) },
    {
      bySource: true,
      daily: true,
      scope: includeCatalog
        ? undefined
        : exists(
            getDb()
              .select({ id: productGoals.id })
              .from(productGoals)
              .where(
                and(
                  eq(productGoals.workspaceId, workspaceId),
                  eq(productGoals.enabled, true),
                  eq(productGoals.productId, metricPoints.productId),
                  eq(productGoals.metric, metricPoints.metric),
                ),
              ),
          ),
    },
  );
  // Goal buckets are daily. Merge sources and currencies in snapshot order for unscoped goals.
  return points.sort((a, b) =>
    a.collectedAt < b.collectedAt
      ? -1
      : a.collectedAt > b.collectedAt
        ? 1
        : a.summary.latestId - b.summary.latestId,
  );
}
