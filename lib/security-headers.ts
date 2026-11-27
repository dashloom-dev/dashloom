export const BASE_SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ['X-Content-Type-Options', 'nosniff'],
  ['X-Frame-Options', 'DENY'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()'],
  ['Cross-Origin-Opener-Policy', 'same-origin-allow-popups'],
];

export const HSTS_HEADER_VALUE = 'max-age=31536000; includeSubDomains';

export function withSecurityHeaders(response: Response, request: Request): Response {
  if (response.status === 101) return response;
  const headers = new Headers(response.headers);
  for (const [key, value] of BASE_SECURITY_HEADERS) {
    if (!headers.has(key)) headers.set(key, value);
  }
  try {
    if (new URL(request.url).protocol === 'https:' && !headers.has('Strict-Transport-Security')) {
      headers.set('Strict-Transport-Security', HSTS_HEADER_VALUE);
    }
  } catch {
    // Ignore unparseable request URLs.
  }
  const body = response.status === 204 || response.status === 304 ? null : response.body;
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
