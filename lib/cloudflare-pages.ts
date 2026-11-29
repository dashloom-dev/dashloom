import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { connectorAccounts, metricPoints, productConnectorMappings, syncRuns } from '@/db/schema';
import { cloudflarePagesDeploymentMetrics, type CloudflarePagesDeployment } from './cloudflare-pages-metrics';
import { decryptSecret } from './crypto';
import { SYNC_HISTORY_DAYS } from './history-window';

type Credentials = { accountId: string; apiToken: string };
type Project = { id?: string; name?: string };
type Page<T> = {
  success?: boolean;
  result?: T;
  result_info?: { page?: number; total_pages?: number };
  errors?: Array<{ message?: string }>;
};

function projectName(value: string) {
  const normalized = value.trim();
  if (!/^[a-z0-9][a-z0-9-]{0,57}[a-z0-9]$|^[a-z0-9]$/.test(normalized))
    throw new Error('Use the exact Cloudflare Pages project name.');
  return normalized;
}
async function pagesGet<T>(credentials: Credentials, path: string) {
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(credentials.accountId)}/pages${path}`,
    {
      headers: { authorization: `Bearer ${credentials.apiToken}`, accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!response.ok)
    throw new Error(
      `Cloudflare Pages returned HTTP ${response.status}. Check Account ID, Pages Read permission, and project access.`,
    );
  const payload = (await response.json()) as Page<T>;
  if (!payload.success)
    throw new Error(payload.errors?.[0]?.message || 'Cloudflare Pages returned an error.');
  return payload;
}

export async function validateCloudflarePagesProject(credentials: Credentials, value: string) {
  const requested = projectName(value);
  const payload = await pagesGet<Project>(credentials, `/projects/${encodeURIComponent(requested)}`);
  if (!payload.result?.id || !payload.result.name)
    throw new Error('Cloudflare Pages project metadata is unavailable.');
  return { projectId: payload.result.id, projectName: payload.result.name } as const;
}

async function listDeployments(credentials: Credentials, project: string) {
  const rows: CloudflarePagesDeployment[] = [];
  let truncated = false;
  for (let page = 1; page <= 5; page += 1) {
    const payload = await pagesGet<CloudflarePagesDeployment[]>(
      credentials,
      `/projects/${encodeURIComponent(projectName(project))}/deployments?page=${page}&per_page=100`,
    );
    rows.push(...(payload.result || []));
    const totalPages = payload.result_info?.total_pages || page;
    if (page >= totalPages) return { rows, truncated: false };
    if (page === 5) truncated = true;
  }
  return { rows, truncated };
}

export async function syncCloudflarePagesWorkspace(workspaceId: string) {
  const db = getDb();
  const mappings = await db
    .select({ mapping: productConnectorMappings, connector: connectorAccounts })
    .from(productConnectorMappings)
    .innerJoin(connectorAccounts, eq(productConnectorMappings.connectorAccountId, connectorAccounts.id))
    .where(
      and(
        eq(productConnectorMappings.workspaceId, workspaceId),
        eq(productConnectorMappings.source, 'cloudflare_pages'),
        eq(productConnectorMappings.enabled, true),
        eq(connectorAccounts.status, 'connected'),
      ),
    );
  if (!mappings.length) throw new Error('No connected Cloudflare Pages project mappings were found.');
  let written = 0;
  const summaries: Array<{ connectorId: string; project: string; records: number; truncated: boolean }> = [];
  for (const item of mappings) {
    const runId = crypto.randomUUID();
    await db.insert(syncRuns).values({
      id: runId,
      workspaceId,
      connectorAccountId: item.connector.id,
      source: 'cloudflare_pages',
      status: 'running',
      startedAt: new Date().toISOString(),
    });
    try {
      if (!item.connector.encryptedCredentials) throw new Error('Cloudflare Pages credentials are missing.');
      const credentials = JSON.parse(
        await decryptSecret(
          item.connector.encryptedCredentials,
          `connector:${workspaceId}:${item.connector.id}`,
        ),
      ) as Credentials;
      const cutoff = new Date(Date.now() - SYNC_HISTORY_DAYS * 86400000);
      const deployments = await listDeployments(
        credentials,
        item.mapping.resourceLabel || item.mapping.resourceId,
      );
      const bounded = deployments.rows.filter((row) => {
        const created = row.created_on ? Date.parse(row.created_on) : Number.NaN;
        return Number.isFinite(created) && created >= cutoff.getTime();
      });
      const values = cloudflarePagesDeploymentMetrics(bounded);
      const dimensionsJson = JSON.stringify({
        project: item.mapping.resourceLabel || item.mapping.resourceId,
        truncated: deployments.truncated,
        ...(deployments.truncated ? { truncationReason: 'cloudflare_pages_500_deployment_cap' } : {}),
      });
      const collectedAt = new Date().toISOString();
      const today = collectedAt.slice(0, 10);
      const metrics = [
        'pages_deployments',
        'pages_successful_deployments',
        'pages_failed_deployments',
        'pages_canceled_deployments',
        'pages_production_deployments',
        'pages_skipped_deployments',
        'pages_deployment_duration_ms',
        'pages_last_completed_deployment_success',
        'pages_days_since_deployment',
      ];
      await db
        .delete(metricPoints)
        .where(
          and(
            eq(metricPoints.workspaceId, workspaceId),
            eq(metricPoints.productId, item.mapping.productId),
            eq(metricPoints.source, 'cloudflare_pages'),
            inArray(metricPoints.metric, metrics),
            gte(metricPoints.metricDate, cutoff.toISOString().slice(0, 10)),
          ),
        );
      const points: Array<{
        workspaceId: string;
        productId: string;
        source: string;
        metric: string;
        metricDate: string;
        value: number;
        dimensionsJson: string;
        collectedAt: string;
      }> = [];
      for (const [metric, value] of Object.entries(values.stocks))
        if (value !== null)
          points.push({
            workspaceId,
            productId: item.mapping.productId,
            source: 'cloudflare_pages',
            metric,
            metricDate: today,
            value,
            dimensionsJson,
            collectedAt,
          });
      for (const [metricDate, value] of values.daily) {
        points.push(
          {
            workspaceId,
            productId: item.mapping.productId,
            source: 'cloudflare_pages',
            metric: 'pages_deployments',
            metricDate,
            value: value.deployments,
            dimensionsJson,
            collectedAt,
          },
          {
            workspaceId,
            productId: item.mapping.productId,
            source: 'cloudflare_pages',
            metric: 'pages_successful_deployments',
            metricDate,
            value: value.successful,
            dimensionsJson,
            collectedAt,
          },
          {
            workspaceId,
            productId: item.mapping.productId,
            source: 'cloudflare_pages',
            metric: 'pages_failed_deployments',
            metricDate,
            value: value.failed,
            dimensionsJson,
            collectedAt,
          },
          {
            workspaceId,
            productId: item.mapping.productId,
            source: 'cloudflare_pages',
            metric: 'pages_canceled_deployments',
            metricDate,
            value: value.canceled,
            dimensionsJson,
            collectedAt,
          },
          {
            workspaceId,
            productId: item.mapping.productId,
            source: 'cloudflare_pages',
            metric: 'pages_production_deployments',
            metricDate,
            value: value.production,
            dimensionsJson,
            collectedAt,
          },
          {
            workspaceId,
            productId: item.mapping.productId,
            source: 'cloudflare_pages',
            metric: 'pages_skipped_deployments',
            metricDate,
            value: value.skipped,
            dimensionsJson,
            collectedAt,
          },
        );
        if (value.durationCount)
          points.push({
            workspaceId,
            productId: item.mapping.productId,
            source: 'cloudflare_pages',
            metric: 'pages_deployment_duration_ms',
            metricDate,
            value: value.durationTotal / value.durationCount,
            dimensionsJson,
            collectedAt,
          });
      }
      for (let index = 0; index < points.length; index += 10)
        await db
          .insert(metricPoints)
          .values(points.slice(index, index + 10))
          .onConflictDoUpdate({
            target: [
              metricPoints.workspaceId,
              metricPoints.productId,
              metricPoints.source,
              metricPoints.metric,
              metricPoints.metricDate,
              metricPoints.dimensionsJson,
            ],
            set: { value: sql`excluded.value`, collectedAt: sql`excluded.collected_at` },
          });
      written += points.length;
      summaries.push({
        connectorId: item.connector.id,
        project: item.mapping.resourceLabel || item.mapping.resourceId,
        records: points.length,
        truncated: deployments.truncated,
      });
      await db
        .update(syncRuns)
        .set({
          status: deployments.truncated ? 'partial' : 'success',
          recordsWritten: points.length,
          errorMessage: deployments.truncated
            ? 'Cloudflare Pages returned more than the bounded 500-deployment collection limit.'
            : null,
          finishedAt: new Date().toISOString(),
        })
        .where(eq(syncRuns.id, runId));
      await db
        .update(connectorAccounts)
        .set({
          status: 'connected',
          lastCheckedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        })
        .where(
          and(eq(connectorAccounts.id, item.connector.id), eq(connectorAccounts.workspaceId, workspaceId)),
        );
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 500) : 'Cloudflare Pages sync failed.';
      await db
        .update(syncRuns)
        .set({
          status: 'error',
          errorCode: 'CLOUDFLARE_PAGES_SYNC_FAILED',
          errorMessage: message,
          finishedAt: new Date().toISOString(),
        })
        .where(eq(syncRuns.id, runId));
      await db
        .update(connectorAccounts)
        .set({
          status: 'attention',
          lastCheckedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        })
        .where(
          and(eq(connectorAccounts.id, item.connector.id), eq(connectorAccounts.workspaceId, workspaceId)),
        );
      throw error;
    }
  }
  return { written, connectors: summaries };
}
