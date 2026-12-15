import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { storedDate, useLocalDates } from '../app/use-local-dates.ts';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const dashboard = fileURLToPath(new URL('../app/dashboard/', import.meta.url));
const read = (path: string) => readFileSync(join(dashboard, path), 'utf8');

test('the layout never rewrites text across a streamed dashboard page boundary', () => {
  const language = read('dashboard-language.tsx');
  const [layout, page] = language.split('export function DashboardPage(');
  assert.ok(page);
  assert.doesNotMatch(layout, /document\.querySelector|new MutationObserver|translateSubtree\(\[/);
  assert.match(page, /const root = page\.current/);
  assert.match(page, /ref=\{page\}/);
  assert.match(page, /locale !== 'zh'/);
  assert.match(page, /return \(\) => observer\.disconnect\(\)/);
  assert.doesNotMatch(language, /suppressHydrationWarning|setTimeout|requestIdleCallback/);
  assert.match(read('../document-language.tsx'), /pathname === '\/dashboard'/);
  assert.match(read('loading.tsx'), /useDashboardLocale\(\)/);
});

test('dashboard routes and their empty states own their translation lifetime', () => {
  const files = readdirSync(dashboard, { recursive: true, encoding: 'utf8' }).filter((file) =>
    /(^|[/\\])(page|data-dashboard)\.tsx$/.test(file),
  );
  assert.ok(files.includes('page.tsx'));
  for (const file of files) {
    const source = read(file);
    assert.match(source, /<DashboardPage className="app-page[ "]/, file);
    assert.doesNotMatch(source, /<div className="(?:app-page[ "]|empty-state")/, file);
  }
});

test('server timestamps have a fixed initial snapshot across a local midnight', () => {
  function Sample() {
    const { dateOnly, dateTime } = useLocalDates();
    const value = '2026-12-16T04:30:00+08:00';
    return [dateOnly(value, 'zh-CN'), dateTime(value, 'zh-CN'), dateTime(value, 'en-US')].join(' / ');
  }
  assert.equal(
    renderToStaticMarkup(createElement(Sample)),
    '2026-12-15 / 2026-12-15 20:30:00 UTC / 2026-12-15 20:30:00 UTC',
  );
});

test('D1 UTC timestamps and offset timestamps identify the same instant in every client zone', () => {
  const expected = '2026-12-15T18:06:44.000Z';
  for (const value of [
    '2026-12-15 18:06:44',
    '2026-12-15T18:06:44.000',
    '2026-12-16T02:06:44+08:00',
    expected,
  ]) {
    assert.equal(storedDate(value).toISOString(), expected);
  }
});
