import assert from 'node:assert/strict';
import test from 'node:test';
import {
  chartMetrics,
  dateOffset,
  seriesFor,
  formatMetric,
  metricDelta,
  combineSeries,
  groupedSeries,
  metricKey,
} from '../lib/dashboard-series.ts';

function point(
  metric: string,
  value: number,
  offset = 0,
  currency?: string,
  productId = 'a',
  source = 'import',
) {
  return {
    metric,
    value,
    metricDate: dateOffset(offset),
    productId,
    source,
    dimensionsJson: JSON.stringify({ currency }),
  };
}

test('each currency has its own series, including untagged amounts and malformed dimensions', () => {
  const rows = seriesFor(
    [
      point('revenue', 10, 0, 'EUR'),
      point('revenue', 15, -1, 'eur'),
      point('revenue', 90, 0, 'USD'),
      point('revenue', 7),
      { ...point('revenue', 2), dimensionsJson: '{' },
      point('revenue', 40, -7, 'eur'),
    ],
    7,
  );
  assert.deepEqual(
    rows.map((row) => [row.current, row.previous]),
    [
      [90, null],
      [25, 40],
      [9, null],
    ],
  );
  assert.doesNotMatch(formatMetric(10, 'revenue'), /\$|USD/);
  assert.doesNotMatch(formatMetric(10, 'paid_customers', 'eur'), /€|EUR/);
});
test('customer and subscription snapshots use the latest observation even for out-of-order data', () => {
  for (const metric of ['active_subscriptions', 'trialing_customers']) {
    assert.equal(seriesFor([point(metric, 4), point(metric, 9, -2)], 7)[0].current, 4);
  }
});
test('exclude future and prior-only series, keep genuine zeroes', () => {
  const rows = seriesFor(
    [point('orders', 9, 1), point('sales', 15, -10), point('clicks', 0), point('clicks', 8, -7)],
    7,
  );
  assert.deepEqual(
    rows.map((row) => row.metric),
    ['clicks'],
  );
  assert.equal(metricDelta(rows[0]), -100);
});
test('CTR values from search connectors are fractions', () => {
  assert.equal(formatMetric(0.125, 'ctr'), '12.5%');
});

test('chart selection isolates currencies, preserves product stocks and averages ratios', () => {
  const rows = seriesFor(
    [
      point('mrr', 10, 0, 'USD'),
      point('mrr', 5, 0, 'usd', 'b'),
      point('mrr', 70, 0, 'EUR'),
      point('ctr', 0.1),
      point('ctr', 0.3, 0, undefined, 'b'),
    ],
    7,
  );
  const metrics = groupedSeries(rows, metricKey);
  const usd = combineSeries(metrics.get('mrr:USD')!);
  assert.equal(usd.current, 15);
  assert.equal(usd.values[0].value, 15);
  assert.equal(usd.previous, null);
  assert.equal(formatMetric(usd.previous, 'mrr', 'USD'), '—');
  assert.throws(() => combineSeries(rows.filter((row) => row.metric === 'mrr')), /currency/);
  const ctr = combineSeries(metrics.get('ctr')!);
  assert.equal(ctr.current, 0.2);
  assert.equal(ctr.values[0].value, 0.2);
  assert.equal(formatMetric(90000, 'pages_deployment_duration_ms'), '90.0s');
});

test('portfolio compares all observations in each period without creating prior-only options', () => {
  const points = [
    point('clicks', 10),
    point('clicks', 10, -7),
    point('clicks', 90, -7, undefined, 'b'),
    point('orders', 40, -7),
  ];
  const choices = chartMetrics(points, 7);
  assert.deepEqual([...choices.keys()], ['clicks']);
  assert.equal(metricDelta(combineSeries(choices.get('clicks')!)), -90);
});

test('same-day snapshots use the last collected value in database order', () => {
  const rows = seriesFor([point('r2_objects', 41), point('r2_objects', 9)], 7);
  assert.equal(rows[0].current, 9);
  assert.equal(rows[0].values[0].value, 9);
});
