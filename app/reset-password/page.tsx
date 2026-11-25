import type { Metadata } from 'next';
import { ResetPasswordForm } from './reset-password-form';
import { getDeploymentLocale } from '@/lib/deployment-locale';

export function generateMetadata(): Metadata {
  const zh = getDeploymentLocale() === 'zh';
  return {
    title: zh ? '重置密码 — Dashloom' : 'Reset Password — Dashloom',
    robots: { index: false, follow: false },
  };
}

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const query = await searchParams;
  return <ResetPasswordForm token={query.token || ''} initialError={query.error || ''} locale={getDeploymentLocale()} />;
}
