import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('dashboard loading excludes only bounded GSC breakdown rows and retains GA4 page views', () => {
  const source = readFileSync(new URL('../lib/dashboard-data.ts', import.meta.url), 'utf8');
  const policy = readFileSync(new URL('../lib/dashboard-summary.ts', import.meta.url), 'utf8');
  assert.match(
    policy,
    /dashboardBreakdownMetrics\s*=\s*\[\s*'query_clicks',\s*'query_impressions',\s*'query_position',\s*'page_clicks',\s*'page_impressions',\s*'page_position',?\s*\]/,
  );
  assert.match(source, /import \{ dashboardBreakdownMetrics \} from '\.\/dashboard-summary'/);
  assert.match(source, /notInArray\(metricPoints\.metric, dashboardBreakdownMetrics\)/);
  assert.doesNotMatch(source, /glob 'page_\*'/);
  assert.doesNotMatch(source, /['"]page_views['"][,\]]/);
});
