import { addRollupValue, finishRollup, metricRollup, type RollupAccumulator } from './metric-rollup.ts';

export type DashboardPoint = {
  productId: string;
  source: string;
  metric: string;
  metricDate: string;
  value: number;
  dimensionsJson: string;
};

export type MetricSeries = {
  productId: string;
  metric: string;
  source: string;
  currency: string | null;
  values: Array<{ date: string; value: number }>;
  current: number;
  previous: number | null;
  latestDate: string;
};

export function dateOffset(offset: number) {
  return new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
}

function accumulator(): RollupAccumulator {
  return { sum: 0, count: 0, latestDate: '', latestValue: 0 };
}

function currencyOf(dimensions: string) {
  if (dimensions === '{}') return null;
  try {
    const code = JSON.parse(dimensions)?.currency;
    return typeof code === 'string' && /^[a-z]{3}$/i.test(code) ? code.toUpperCase() : null;
  } catch {
    return null;
  }
}

export function seriesFor(
  points: DashboardPoint[],
  range: number,
  productId?: string | null,
  includePriorOnly = false,
): MetricSeries[] {
  const today = dateOffset(0);
  const start = dateOffset(1 - range);
  const priorStart = dateOffset(1 - range * 2);
  const groups = new Map<
    string,
    {
      productId: string;
      source: string;
      metric: string;
      currency: string | null;
      current: RollupAccumulator;
      previous: RollupAccumulator;
      daily: Map<string, RollupAccumulator>;
    }
  >();
  for (const point of points) {
    const { metricDate, value, source, metric } = point;
    if ((productId && productId !== point.productId) || metricDate < priorStart || metricDate > today)
      continue;
    const currency = currencyOf(point.dimensionsJson);
    const key = JSON.stringify([point.productId, source, metric, currency]);
    let group = groups.get(key);
    if (!group) {
      group = {
        productId: point.productId,
        source,
        metric,
        currency,
        current: accumulator(),
        previous: accumulator(),
        daily: new Map(),
      };
      groups.set(key, group);
    }
    if (metricDate < start) {
      addRollupValue(group.previous, metricDate, value);
      continue;
    }
    addRollupValue(group.current, metricDate, value);
    const day = group.daily.get(metricDate) ?? accumulator();
    addRollupValue(day, metricDate, value);
    group.daily.set(metricDate, day);
  }
  return [...groups.values()]
    .filter((group) => includePriorOnly || group.current.count)
    .map(({ productId, source, metric, currency, current, previous, daily }) => ({
      productId,
      source,
      metric,
      currency,
      current: finishRollup(metric, current),
      previous: previous.count ? finishRollup(metric, previous) : null,
      latestDate: current.latestDate,
      values: [...daily]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, day]) => ({ date, value: finishRollup(metric, day) })),
    }))
    .sort((a, b) => b.current - a.current);
}

export function metricKey(row: MetricSeries) {
  return row.currency ? `${row.metric}:${row.currency}` : row.metric;
}

// A product can go quiet while another still reports the same metric.
// Keep both products in the comparison, but only offer current metrics.
export function chartMetrics(points: DashboardPoint[], range: number) {
  const rows = seriesFor(points, range, null, true);
  const metrics = groupedSeries(rows, metricKey);
  for (const [key, items] of metrics) {
    if (!items.some((row) => row.latestDate)) metrics.delete(key);
  }
  return metrics;
}

export function groupedSeries(rows: MetricSeries[], key: (row: MetricSeries) => string) {
  const groups = new Map<string, MetricSeries[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}

// Stocks are already reduced to one snapshot per product and source. Ratios
// use the mean of observed series, with missing days omitted.
export function combineSeries(rows: MetricSeries[]) {
  const first = rows[0];
  if (!first || rows.some((row) => row.metric !== first.metric || row.currency !== first.currency))
    throw new Error('Select one metric and currency before combining series.');
  const average = metricRollup(first.metric) === 'average';
  const combine = (values: number[]) => values.reduce((a, b) => a + b, 0) / (average ? values.length : 1);
  const daily = new Map<string, number[]>();
  for (const row of rows) {
    for (const { date, value } of row.values) {
      const values = daily.get(date);
      if (values) values.push(value);
      else daily.set(date, [value]);
    }
  }
  const previous = rows.flatMap((row) => (row.previous === null ? [] : [row.previous]));
  return {
    current: combine(rows.filter((row) => row.latestDate).map((row) => row.current)),
    previous: previous.length ? combine(previous) : null,
    latestDate: rows.reduce((latest, row) => (row.latestDate > latest ? row.latestDate : latest), ''),
    values: [...daily]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, values]) => ({ date, value: combine(values) })),
  };
}

export function pickMetric(series: MetricSeries[], candidates: string[]) {
  return candidates.map((metric) => series.find((row) => row.metric === metric)).find(Boolean);
}

function monetary(metric: string) {
  return metric.includes('revenue') || ['mrr', 'arr', 'refunds', 'chargebacks'].includes(metric);
}

export function metricLabel(metric: string, currency?: string | null, zh = false) {
  const label = metric
    .split('_')
    .map((word) =>
      ['mrr', 'arr', 'ctr'].includes(word)
        ? word.toUpperCase()
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(' ');
  const unit = currency || (monetary(metric) ? (zh ? '币种未设置' : 'Currency unset') : '');
  return unit ? `${label} · ${unit}` : label;
}

export function metricDelta(series?: Pick<MetricSeries, 'current' | 'previous'>) {
  if (!series?.previous) return null;
  return ((series.current - series.previous) / Math.abs(series.previous)) * 100;
}

export function formatMetric(value: number | null, metric = '', currency?: string | null) {
  if (value === null) return '—';
  const notation = Math.abs(value) >= 10000 ? 'compact' : 'standard';
  if (currency && monetary(metric))
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      notation,
      maximumFractionDigits: 2,
    }).format(value);
  if (metric === 'ctr' || metric.endsWith('_ctr')) return `${(value * 100).toFixed(1)}%`;
  if (metric.endsWith('_rate')) return `${(Math.abs(value) <= 1 ? value * 100 : value).toFixed(1)}%`;
  if (metric.endsWith('_duration_ms')) return `${(value / 1000).toFixed(1)}s`;
  if (metric.includes('duration') || metric.endsWith('_seconds'))
    return `${Math.round(value).toLocaleString()}s`;
  return new Intl.NumberFormat('en-US', { notation, maximumFractionDigits: monetary(metric) ? 2 : 1 }).format(
    value,
  );
}
