import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGuidedD1Configuration, validateReadOnlyQuery } from '../lib/d1-query.ts';
import { assertSafeHttpsUrl, assertSafeRemoteUrl, parseIpv6Groups } from '../lib/safe-url.ts';
import { nextScheduleRun } from '../lib/schedule-time.ts';

test('D1 query validator accepts bounded aggregate reads', () => {
  const result = validateReadOnlyQuery({
    sql: '  SELECT date(created_at) AS metric_date, count(*) AS signups FROM users GROUP BY metric_date  ',
    dateColumn: 'metric_date',
    metrics: { signups: 'signups' },
  });
  assert.match(result.sql, /^SELECT/);
});

test('D1 query validator rejects mutations, stacked statements, recursive CTEs, comments, and unsafe names', () => {
  for (const sql of [
    'DELETE FROM users',
    'SELECT * FROM users; DROP TABLE users',
    'SELECT * FROM users -- ignore',
    'PRAGMA table_info(users)',
    'WITH RECURSIVE loop(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM loop) SELECT n FROM loop',
  ])
    assert.throws(() =>
      validateReadOnlyQuery({ sql, dateColumn: 'metric_date', metrics: { value: 'value' } }),
    );
  assert.throws(() =>
    validateReadOnlyQuery({
      sql: 'SELECT date, value FROM metrics',
      dateColumn: 'date value',
      metrics: { value: 'value' },
    }),
  );
  assert.throws(() =>
    validateReadOnlyQuery({
      sql: 'SELECT date, value FROM metrics',
      dateColumn: 'date',
      metrics: { value: 'bad-name' },
    }),
  );
  assert.throws(() =>
    buildGuidedD1Configuration([
      {
        metric: "revenue' OR '1'='1" as never,
        resource: 'orders',
        valueColumn: 'amount',
        dateColumn: 'created_at',
        confidence: 'high',
        reason: 'orders.amount',
      },
    ]),
  );
});

test('HTTPS URL validator blocks credentials and non-public literal IPv4/IPv6 destinations', () => {
  assert.equal(assertSafeHttpsUrl('https://example.com/hook').hostname, 'example.com');
  assert.equal(
    assertSafeHttpsUrl('https://[2606:4700:4700::1111]/dns-query').hostname,
    '[2606:4700:4700::1111]',
  );
  for (const url of [
    'http://example.com',
    'https://user:pass@example.com',
    'https://localhost/hook',
    'https://sub.localhost/hook',
    'https://127.0.0.1',
    'https://10.1.2.3',
    'https://100.64.1.2',
    'https://169.254.169.254',
    'https://192.168.1.1',
    'https://198.51.100.7',
    'https://203.0.113.4',
    'https://[::]/',
    'https://[::1]/',
    'https://[::ffff:127.0.0.1]/admin',
    'https://[::ffff:169.254.169.254]/latest/meta-data/',
    'https://[::ffff:10.0.0.1]/',
    'https://[::ffff:192.168.1.1]/',
    'https://[0:0:0:0:0:ffff:7f00:1]/',
    'https://[64:ff9b::127.0.0.1]/',
    'https://[fc00::1]/',
    'https://[fd12:3456::1]/',
    'https://[fe80::1]/',
    'https://[2001:db8::1]/',
    'https://[2002:7f00:0001::1]/',
    'https://[2002:a9fe:a9fe::1]/',
  ])
    assert.throws(() => assertSafeHttpsUrl(url), `expected blocked URL: ${url}`);
});

test('assertSafeRemoteUrl rejects private DNS answers and IPv4-mapped IPv6 literals', async () => {
  await assert.rejects(() => assertSafeRemoteUrl('https://[::ffff:169.254.169.254]/latest'));
  assert.equal(
    (await assertSafeRemoteUrl('https://[2606:4700:4700::1111]/ok')).hostname,
    '[2606:4700:4700::1111]',
  );
  assert.deepEqual(parseIpv6Groups('::ffff:7f00:1'), [0, 0, 0, 0, 0, 0xffff, 0x7f00, 1]);

  const privateAnswerFetch: typeof fetch = async () =>
    Response.json({ Answer: [{ type: 28, data: '::ffff:7f00:1' }] });
  await assert.rejects(() =>
    assertSafeRemoteUrl('https://rebind.example/hook', 'Webhook', privateAnswerFetch),
  );

  const publicAnswerFetch: typeof fetch = async (input) => {
    const type = new URL(String(input)).searchParams.get('type');
    return Response.json({ Answer: type === 'A' ? [{ type: 1, data: '93.184.216.34' }] : [] });
  };
  const valid = await assertSafeRemoteUrl('https://public.example/hook', 'Webhook', publicAnswerFetch);
  assert.equal(valid.hostname, 'public.example');
});

test('schedule calculation honors timezone, weekday, and short months', () => {
  assert.equal(
    nextScheduleRun(
      { cadence: 'weekly', timezone: 'Asia/Shanghai', hourLocal: 8, dayOfWeek: 1 },
      new Date('2026-08-25T10:00:00.000Z'),
    ),
    '2026-08-31T00:00:00.000Z',
  );
  assert.equal(
    nextScheduleRun(
      { cadence: 'monthly', timezone: 'UTC', hourLocal: 8, dayOfMonth: 31 },
      new Date('2026-02-01T00:00:00.000Z'),
    ),
    '2026-02-28T08:00:00.000Z',
  );
  assert.equal(
    nextScheduleRun(
      { cadence: 'daily', timezone: 'UTC', hourLocal: 8 },
      new Date('2026-08-25T10:00:00.000Z'),
    ),
    '2026-08-26T08:00:00.000Z',
  );
});
