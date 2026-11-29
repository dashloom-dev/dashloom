import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { connectorAccounts, metricPoints, productConnectorMappings, syncRuns } from '@/db/schema';
import { decryptSecret } from './crypto';
import { vercelDeploymentMetrics, type VercelDeployment } from './vercel-metrics';
import { SYNC_HISTORY_DAYS } from './history-window';

const apiOrigin = 'https://api.vercel.com';
type Credentials = { token: string; teamId: string | null };
type Project = { id: string; name: string; accountId: string };
type DeploymentPage = { deployments: VercelDeployment[]; pagination?: { next?: number | null } };

function scopeQuery(teamId: string | null) {
  return teamId ? `teamId=${encodeURIComponent(teamId)}` : '';
}
async function vercelGet<T>(token: string, path: string) {
  const response = await fetch(`${apiOrigin}${path}`, {
    headers: { accept: 'application/json', authorization: `Bearer ${token}`, 'user-agent': 'Dashloom' },
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const reset = response.headers.get('x-ratelimit-reset');
    const suffix = reset ? ` Rate limit resets at ${new Date(Number(reset) * 1000).toISOString()}.` : '';
    throw new Error(
      `Vercel returned HTTP ${response.status}. Check token scope, Team ID, and project access.${suffix}`,
    );
  }
  return response.json() as Promise<T>;
}
function projectPath(value: string) {
  const normalized = value.trim();
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(normalized) || normalized.includes('..'))
    throw new Error('Use a Vercel project ID or name.');
  return normalized;
}

export async function validateVercelCredentials(token: string, project: string, teamId?: string | null) {
  const normalizedTeam = teamId?.trim() || null;
  if (normalizedTeam && !/^[A-Za-z0-9_.-]{2,100}$/.test(normalizedTeam))
    throw new Error('Vercel Team ID is invalid.');
  const query = scopeQuery(normalizedTeam);
  const result = await vercelGet<Project>(
    token,
    `/v9/projects/${encodeURIComponent(projectPath(project))}${query ? `?${query}` : ''}`,
  );
  if (!result.id || !result.name || !result.accountId)
    throw new Error('Vercel project metadata is unavailable.');
  return {
    accountId: result.accountId,
    projectId: result.id,
    projectName: result.name,
    teamId: normalizedTeam,
  };
}

async function listDeployments(token: string, projectId: string, teamId: string | null, since: number) {
  const rows: VercelDeployment[] = [];
  let until: number | null = null;
  let truncated = false;
  for (let page = 0; page < 3; page += 1) {
    const params = new URLSearchParams({ projectId, limit: '100', since: String(since) });
    if (teamId) params.set('teamId', teamId);
    if (until) params.set('until', String(until));
    const result = await vercelGet<DeploymentPage>(token, `/v6/deployments?${params}`);
    rows.push(...result.deployments);
    until = result.pagination?.next || null;
    if (!until) return { rows, truncated: false };
  }
  truncated = Boolean(until);
  return { rows, truncated };
}

export async function syncVercelWorkspace(workspaceId: string) {
  const db = getDb();
  const mappings = await db
    .select({ mapping: productConnectorMappings, connector: connectorAccounts })
    .from(productConnectorMappings)
    .innerJoin(connectorAccounts, eq(productConnectorMappings.connectorAccountId, connectorAccounts.id))
    .where(
      and(
        eq(productConnectorMappings.workspaceId, workspaceId),
        eq(productConnectorMappings.source, 'vercel'),
        eq(productConnectorMappings.enabled, true),
        eq(connectorAccounts.status, 'connected'),
      ),
    );
  if (!mappings.length) throw new Error('No connected Vercel project mappings were found.');
  let written = 0;
  const summaries: Array<{ connectorId: string; project: string; records: number; truncated: boolean }> = [];
  for (const item of mappings) {
    const runId = crypto.randomUUID();
    await db.insert(syncRuns).values({
      id: runId,
      workspaceId,
      connectorAccountId: item.connector.id,
      source: 'vercel',
      status: 'running',
      startedAt: new Date().toISOString(),
    });
    try {
      if (!item.connector.encryptedCredentials) throw new Error('Vercel credentials are missing.');
      const credentials = JSON.parse(
        await decryptSecret(
          item.connector.encryptedCredentials,
          `connector:${workspaceId}:${item.connector.id}`,
        ),
      ) as Credentials;
      const cutoff = new Date(Date.now() - SYNC_HISTORY_DAYS * 86400000);
      const deployments = await listDeployments(
        credentials.token,
        item.mapping.resourceId,
        credentials.teamId,
        cutoff.getTime(),
      );
      const values = vercelDeploymentMetrics(deployments.rows);
      const dimensionsJson = JSON.stringify({
        project: item.mapping.resourceLabel || item.mapping.resourceId,
      });
      const collectedAt = new Date().toISOString();
      const today = collectedAt.slice(0, 10);
      const flowMetrics = [
        'vercel_deployments',
        'vercel_successful_deployments',
        'vercel_failed_deployments',
        'vercel_canceled_deployments',
        'vercel_production_deployments',
        'vercel_deployment_duration_ms',
      ];
      await db
        .delete(metricPoints)
        .where(
          and(
            eq(metricPoints.workspaceId, workspaceId),
            eq(metricPoints.productId, item.mapping.productId),
            eq(metricPoints.source, 'vercel'),
            inArray(metricPoints.metric, flowMetrics),
            gte(metricPoints.metricDate, cutoff.toISOString().slice(0, 10)),
          ),
        );
      const points = Object.entries(values.stocks).map(([metric, value]) => ({
        workspaceId,
        productId: item.mapping.productId,
        source: 'vercel',
        metric,
        metricDate: today,
        value,
        dimensionsJson,
        collectedAt,
      }));
      for (const [metricDate, value] of values.daily) {
        points.push(
          {
            workspaceId,
            productId: item.mapping.productId,
            source: 'vercel',
            metric: 'vercel_deployments',
            metricDate,
            value: value.deployments,
            dimensionsJson,
            collectedAt,
          },
          {
            workspaceId,
            productId: item.mapping.productId,
            source: 'vercel',
            metric: 'vercel_successful_deployments',
            metricDate,
            value: value.successful,
            dimensionsJson,
            collectedAt,
          },
          {
            workspaceId,
            productId: item.mapping.productId,
            source: 'vercel',
            metric: 'vercel_failed_deployments',
            metricDate,
            value: value.failed,
            dimensionsJson,
            collectedAt,
          },
          {
            workspaceId,
            productId: item.mapping.productId,
            source: 'vercel',
            metric: 'vercel_canceled_deployments',
            metricDate,
            value: value.canceled,
            dimensionsJson,
            collectedAt,
          },
          {
            workspaceId,
            productId: item.mapping.productId,
            source: 'vercel',
            metric: 'vercel_production_deployments',
            metricDate,
            value: value.production,
            dimensionsJson,
            collectedAt,
          },
        );
        if (value.durationCount)
          points.push({
            workspaceId,
            productId: item.mapping.productId,
            source: 'vercel',
            metric: 'vercel_deployment_duration_ms',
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
        .set({ status: 'success', recordsWritten: points.length, finishedAt: new Date().toISOString() })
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
      const message = error instanceof Error ? error.message.slice(0, 500) : 'Vercel sync failed.';
      await db
        .update(syncRuns)
        .set({
          status: 'error',
          errorCode: 'VERCEL_SYNC_FAILED',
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
