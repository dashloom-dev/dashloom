import { and, eq, gte, lte, desc, ne, notInArray } from 'drizzle-orm';
import { getDb } from '@/db';
import { metricPoints, products } from '@/db/schema';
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
    getDb()
      .select({
        productId: metricPoints.productId,
        source: metricPoints.source,
        metric: metricPoints.metric,
        metricDate: metricPoints.metricDate,
        value: metricPoints.value,
        dimensionsJson: metricPoints.dimensionsJson,
      })
      .from(metricPoints)
      .innerJoin(products, eq(products.id, metricPoints.productId))
      .where(
        and(
          eq(metricPoints.workspaceId, workspaceId),
          eq(products.workspaceId, workspaceId),
          includeArchived ? undefined : ne(products.status, 'archived'),
          productId ? eq(metricPoints.productId, productId) : undefined,
          lte(metricPoints.metricDate, dateOffset(0)),
          gte(metricPoints.metricDate, dateOffset(-(days - 1))),
          notInArray(metricPoints.metric, dashboardBreakdownMetrics),
        ),
      )
      .orderBy(desc(metricPoints.metricDate), desc(metricPoints.collectedAt), desc(metricPoints.id))
      .limit(30001),
  ]);
  // Retain newest records at the cap, then process same-day snapshots oldest first.
  return {
    products: productRows,
    points: points.slice(0, 30000).reverse(),
    truncated: points.length > 30000,
  };
}
