'use client';

import { useDashboardLocale } from './dashboard-language';

export default function DashboardLoading() {
  const zh = useDashboardLocale() === 'zh';
  return (
    <div className="dashboard-route-loading" role="status" aria-live="polite">
      <i />
      <span>{zh ? '正在加载控制台…' : 'Loading dashboard…'}</span>
    </div>
  );
}
