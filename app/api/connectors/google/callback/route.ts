import { NextResponse } from 'next/server';
import { createAuth } from '@/lib/auth';
import { completeGoogleAuthorization, GOOGLE_OAUTH_NONCE_COOKIE } from '@/lib/google';

function readCookieValue(header: string | null, name: string) {
  if (!header) return null;
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    if (trimmed.slice(0, eqIndex).trim() === name) {
      try {
        return decodeURIComponent(trimmed.slice(eqIndex + 1));
      } catch {
        return trimmed.slice(eqIndex + 1);
      }
    }
  }
  return null;
}

function redirectAndClearNonce(request: Request, targetPath: string) {
  const response = NextResponse.redirect(new URL(targetPath, request.url));
  response.cookies.set(GOOGLE_OAUTH_NONCE_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: new URL(request.url).protocol === 'https:',
    path: '/api/connectors/google/callback',
    maxAge: 0,
  });
  return response;
}

export async function GET(request: Request) {
  const authSession = await createAuth().api.getSession({ headers: request.headers });
  if (!authSession) return redirectAndClearNonce(request, '/login');
  const url = new URL(request.url);
  const state = url.searchParams.get('state');
  const code = url.searchParams.get('code');
  if (url.searchParams.get('error') || !state || !code) return redirectAndClearNonce(request, '/dashboard/sources?google=denied');
  const nonce = readCookieValue(request.headers.get('cookie'), GOOGLE_OAUTH_NONCE_COOKIE);
  if (!nonce) return redirectAndClearNonce(request, '/dashboard/sources?google=error');
  try {
    const result = await completeGoogleAuthorization(state, code, { userId: authSession.user.id, nonce });
    return redirectAndClearNonce(request, `/dashboard/sources?google=connected&resources=${result.resourceCount}`);
  } catch {
    return redirectAndClearNonce(request, '/dashboard/sources?google=error');
  }
}
