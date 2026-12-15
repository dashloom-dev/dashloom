'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

export function DocumentLanguage() {
  const pathname = usePathname();

  useEffect(() => {
    // Self-hosted dashboards use the deployment locale even on unprefixed routes.
    if (pathname === '/dashboard' || pathname.startsWith('/dashboard/')) return;
    document.documentElement.lang = pathname.startsWith('/zh') ? 'zh-CN' : 'en';
  }, [pathname]);

  return null;
}
