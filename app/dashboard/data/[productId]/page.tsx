import Link from 'next/link';
import { ArrowDownRight, ArrowLeft, ArrowUpRight, Cable, Database, ExternalLink, Gauge } from 'lucide-react';
import { notFound } from 'next/navigation';
import { requireServerSession } from '@/lib/session';
import { getPrimaryWorkspace } from '@/lib/workspaces';
import { getDeploymentLocale } from '@/lib/deployment-locale';
import { formatMetric, loadDashboardData, metricDelta, metricLabel, seriesFor } from '@/lib/dashboard-data';
import { DataChart } from '../../data-chart';

export default async function ProductDataPage({
  params,
  searchParams,
}: {
  params: Promise<{ productId: string }>;
  searchParams: Promise<{ range?: string }>;
}) {
  const { user } = await requireServerSession();
  const workspace = await getPrimaryWorkspace(user.id);
  if (!workspace) notFound();
  const [{ productId }, query] = await Promise.all([params, searchParams]);
  const zh = getDeploymentLocale() === 'zh';
  const range = [7, 28, 90].includes(Number(query.range)) ? Number(query.range) : 28;
  const { products, points, truncated } = await loadDashboardData(workspace.id, range * 2, productId, true);
  const product = products.find((item) => item.id === productId);
  if (!product) notFound();
  const series = seriesFor(points, range, productId);
  const sources = [...new Set(series.map((item) => item.source))];
  const latestDate =
    series
      .map((item) => item.latestDate)
      .sort()
      .at(-1) || null;
  const top = series.slice(0, 4);
  const chartLines = top.slice(0, 3).map((item, index) => ({
    label: metricLabel(item.metric, item.currency, zh) + ' · ' + item.source,
    color: ['#59dbae', '#68a8ff', '#a983ff'][index],
    points: item.values,
  }));
  return (
    <div className="app-page product-data-detail">
      <Link className="data-back-link" href={`/dashboard/data?range=${range}`}>
        <ArrowLeft size={15} />
        {zh ? '返回数据总览' : 'Back to data overview'}
      </Link>
      <header className="app-page-head">
        <div>
          <span>{product.category || (zh ? '产品数据' : 'PRODUCT DATA')}</span>
          <h1>{product.name}</h1>
          <p>
            {product.domain || (zh ? '未设置域名' : 'No domain configured')} ·{' '}
            {latestDate
              ? `${zh ? '最近数据' : 'latest evidence'} ${latestDate}`
              : zh
                ? '等待首次数据同步'
                : 'waiting for first synchronization'}
          </p>
        </div>
        <div className="action-head-controls">
          <Link className="app-secondary" href={`/dashboard/charts?product=${product.id}&range=${range}`}>
            {zh ? '在图表中分析' : 'Analyze in charts'} <ExternalLink size={15} />
          </Link>
          <Link className="app-secondary" href="/dashboard/sources">
            {zh ? '管理数据源' : 'Manage sources'}
          </Link>
        </div>
      </header>
      {truncated && (
        <p role="status">
          {zh
            ? '仅显示最近的 30,000 条记录，数值和周期对比可能不完整。请缩短时间范围。'
            : 'Only the latest 30,000 records are shown. Values and comparisons may be incomplete. Choose a shorter range.'}
        </p>
      )}
      <section className="data-toolbar">
        <div className="range-tabs">
          {[7, 28, 90].map((days) => (
            <Link
              aria-current={range === days ? 'page' : undefined}
              href={`/dashboard/data/${productId}?range=${days}`}
              key={days}
            >
              {days} {zh ? '天' : 'days'}
            </Link>
          ))}
        </div>
        <span className="evidence-status">
          <i data-live={Boolean(latestDate)} />
          {latestDate
            ? zh
              ? '真实数据已连接'
              : 'Real evidence connected'
            : zh
              ? '暂无数据'
              : 'No evidence yet'}
        </span>
      </section>
      <section className="product-detail-kpis">
        {top.map((item) => (
          <DetailMetric
            key={`${item.metric}-${item.source}-${item.currency}`}
            label={metricLabel(item.metric, item.currency, zh)}
            source={item.source}
            value={formatMetric(item.current, item.metric, item.currency)}
            delta={metricDelta(item)}
          />
        ))}
        {!top.length && (
          <article>
            <Database />
            <span>{zh ? '指标' : 'Metrics'}</span>
            <strong>—</strong>
            <small>{zh ? '等待数据' : 'Waiting for evidence'}</small>
          </article>
        )}
      </section>
      <section className="data-detail-layout">
        <article className="app-panel data-main-chart">
          <header>
            <div>
              <span>{zh ? '趋势对比' : 'TREND COMPARISON'}</span>
              <h2>{zh ? `最近 ${range} 天的核心指标` : `Core metrics across ${range} days`}</h2>
            </div>
            <div className="chart-legend">
              {chartLines.map((line) => (
                <span key={line.label} style={{ '--legend-color': line.color } as React.CSSProperties}>
                  {line.label}
                </span>
              ))}
            </div>
          </header>
          {chartLines.length ? (
            <DataChart lines={chartLines} height={300} label={`${product.name} metric trends`} />
          ) : (
            <div className="chart-empty">{zh ? '同步数据后显示趋势' : 'Sync data to render trends'}</div>
          )}
        </article>
        <aside className="app-panel data-evidence-panel">
          <div className="panel-title">
            <div>
              <span>{zh ? '数据覆盖' : 'DATA COVERAGE'}</span>
              <h2>{zh ? '来源与新鲜度' : 'Sources and freshness'}</h2>
            </div>
          </div>
          <div className="coverage-mini-stats">
            <span>
              <Cable />
              <strong>{sources.length}</strong>
              <small>{zh ? '数据源' : 'sources'}</small>
            </span>
            <span>
              <Gauge />
              <strong>{series.length}</strong>
              <small>{zh ? '指标' : 'metrics'}</small>
            </span>
          </div>
          <div className="source-list">
            {sources.map((source) => (
              <div key={source}>
                <i />
                <span>
                  <strong>{source.replaceAll('_', ' ')}</strong>
                  <small>
                    {series.filter((item) => item.source === source).length} {zh ? '项指标' : 'metrics'} ·{' '}
                    {series
                      .filter((item) => item.source === source)
                      .map((item) => item.latestDate)
                      .sort()
                      .at(-1) || '—'}
                  </small>
                </span>
              </div>
            ))}
            {!sources.length && (
              <p>
                {zh
                  ? '连接数据源后，这里会显示来源覆盖和最近数据日期。'
                  : 'Connect a source to see coverage and latest evidence dates.'}
              </p>
            )}
          </div>
        </aside>
      </section>
      {series.length > 0 && (
        <section className="app-panel metric-evidence-table">
          <div className="panel-title">
            <div>
              <span>{zh ? '指标明细' : 'METRIC DETAIL'}</span>
              <h2>{zh ? '当前周期与上一周期对比' : 'Current period versus prior period'}</h2>
            </div>
          </div>
          <div className="metric-table">
            <div className="header">
              <span>{zh ? '指标' : 'Metric'}</span>
              <span>{zh ? '来源' : 'Source'}</span>
              <span>{zh ? '当前' : 'Current'}</span>
              <span>{zh ? '上一周期' : 'Previous'}</span>
              <span>{zh ? '变化' : 'Change'}</span>
              <span>{zh ? '最近数据' : 'Latest'}</span>
            </div>
            {series.map((item) => {
              const delta = metricDelta(item);
              return (
                <div key={`${item.metric}-${item.source}-${item.currency}`}>
                  <strong>{metricLabel(item.metric, item.currency, zh)}</strong>
                  <span>{item.source}</span>
                  <span>{formatMetric(item.current, item.metric, item.currency)}</span>
                  <span>{formatMetric(item.previous, item.metric, item.currency)}</span>
                  <b data-tone={delta === null ? 'neutral' : delta >= 0 ? 'positive' : 'negative'}>
                    {delta === null ? '—' : `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}%`}
                  </b>
                  <span>{item.latestDate || '—'}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

function DetailMetric({
  label,
  source,
  value,
  delta,
}: {
  label: string;
  source: string;
  value: string;
  delta: number | null;
}) {
  const positive = delta !== null && delta >= 0;
  return (
    <article>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{source}</small>
      <b data-tone={delta === null ? 'neutral' : positive ? 'positive' : 'negative'}>
        {delta === null ? (
          '—'
        ) : (
          <>
            {positive ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
            {Math.abs(delta).toFixed(1)}%
          </>
        )}
      </b>
    </article>
  );
}
