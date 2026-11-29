export type VercelDeployment = {
  created: number;
  ready?: number | null;
  readyState?: string | null;
  state?: string | null;
  target?: string | null;
};

export function vercelDeploymentMetrics(deployments: VercelDeployment[], now = new Date()) {
  const daily = new Map<
    string,
    {
      deployments: number;
      successful: number;
      failed: number;
      canceled: number;
      production: number;
      durationTotal: number;
      durationCount: number;
    }
  >();
  for (const deployment of deployments) {
    if (!Number.isFinite(deployment.created)) continue;
    const date = new Date(deployment.created).toISOString().slice(0, 10);
    const value = daily.get(date) || {
      deployments: 0,
      successful: 0,
      failed: 0,
      canceled: 0,
      production: 0,
      durationTotal: 0,
      durationCount: 0,
    };
    const state = String(deployment.readyState || deployment.state || '').toUpperCase();
    value.deployments += 1;
    if (state === 'READY') value.successful += 1;
    else if (state === 'ERROR') value.failed += 1;
    else if (state === 'CANCELED') value.canceled += 1;
    if (deployment.target === 'production') value.production += 1;
    if (deployment.ready && deployment.ready >= deployment.created) {
      value.durationTotal += deployment.ready - deployment.created;
      value.durationCount += 1;
    }
    daily.set(date, value);
  }
  const ordered = deployments
    .filter((row) => Number.isFinite(row.created))
    .sort((a, b) => b.created - a.created);
  const latest = ordered[0];
  const latestCompleted = ordered.find((row) =>
    ['READY', 'ERROR', 'CANCELED'].includes(String(row.readyState || row.state || '').toUpperCase()),
  );
  const latestCompletedState = String(
    latestCompleted?.readyState || latestCompleted?.state || '',
  ).toUpperCase();
  return {
    daily,
    stocks: {
      vercel_last_completed_deployment_success: latestCompletedState === 'READY' ? 1 : 0,
      vercel_days_since_deployment: latest
        ? Math.max(0, Math.floor((now.getTime() - latest.created) / 86400000))
        : 0,
    },
  };
}
