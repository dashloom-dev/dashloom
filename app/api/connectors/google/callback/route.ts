import { NextResponse } from 'next/server';
import { createAuth } from '@/lib/auth';
import { completeGoogleAuthorization } from '@/lib/google';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const state = url.searchParams.get('state');
  const code = url.searchParams.get('code');
  if (url.searchParams.get('error') || !state || !code) {
    return NextResponse.redirect(new URL('/dashboard/sources?google=denied', request.url));
  }
  const authSession = await createAuth().api.getSession({ headers: request.headers });
  if (!authSession) {
    return NextResponse.redirect(new URL('/dashboard/sources?google=error', request.url));
  }
  try {
    const result = await completeGoogleAuthorization(state, code, authSession.user.id);
    return NextResponse.redirect(
      new URL(`/dashboard/sources?google=connected&resources=${result.resourceCount}`, request.url),
    );
  } catch {
    return NextResponse.redirect(new URL('/dashboard/sources?google=error', request.url));
  }
}
