const defaultSiteUrl = 'https://dashloom.dev';

function resolveSiteUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL || process.env.APP_URL || '').trim();
  if (raw) {
    try {
      return new URL(raw).origin;
    } catch {
      // fall back to default URL
    }
  }
  return defaultSiteUrl;
}

const siteUrl = resolveSiteUrl();

export const siteConfig = {
  name: 'Dashloom',
  domain: new URL(siteUrl).hostname,
  url: siteUrl,
  github: 'https://github.com/dashloom-dev/dashloom',
  supportEmail: 'support@dashloom.dev',
  tagline: 'Turn every product signal into your next move.',
  description: 'An open-source AI product intelligence platform that monitors product data, explains change, and delivers actionable reports.',
  locales: ['en', 'zh'] as const,
  defaultLocale: 'en' as const,
} as const;
