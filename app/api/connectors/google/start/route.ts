import { NextResponse } from 'next/server';
import { createAuth } from '@/lib/auth';
import { createGoogleAuthorization, GOOGLE_OAUTH_NONCE_COOKIE } from '@/lib/google';
import { getPrimaryWorkspace } from '@/lib/workspaces';

export async function GET(request: Request) {
  const authSession = await createAuth().api.getSession({ headers: request.headers });
  if (!authSession) return NextResponse.redirect(new URL('/login', request.url));
  const workspace = await getPrimaryWorkspace(authSession.user.id);
  if (!workspace) return NextResponse.redirect(new URL('/dashboard/sources?google=workspace-error', request.url));
  if (!['owner', 'admin'].includes(workspace.role)) return NextResponse.redirect(new URL('/dashboard/sources?google=forbidden', request.url));
  try {
    const { authorizationUrl, nonce } = await createGoogleAuthorization(workspace.id, authSession.user.id);
    const response = NextResponse.redirect(authorizationUrl);
    response.cookies.set(GOOGLE_OAUTH_NONCE_COOKIE, nonce, {
      httpOnly: true,
      sameSite: 'lax',
      secure: new URL(request.url).protocol === 'https:',
      path: '/api/connectors/google/callback',
      maxAge: 600,
    });
    return response;
  } catch {
    return NextResponse.redirect(new URL('/dashboard/sources?google=not-configured', request.url));
  }
}
