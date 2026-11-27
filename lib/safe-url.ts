const blockedNames = new Set(['localhost', 'localhost.localdomain', 'metadata.google.internal']);

function parseIpv4Octets(hostname: string): number[] | null {
  const parts = hostname.split('.');
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part))) return null;
  const octets = parts.map(Number);
  if (octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return octets;
}

function blockedIpv4(hostname: string) {
  const octets = parseIpv4Octets(hostname);
  if (!octets) return false;
  const [a, b, c] = octets;
  return (
    a === 0 ||
    a === 10 ||
    (a === 100 && b >= 64 && b <= 127) ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && ((b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99) || b === 168)) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function parseIpv6Hextets(address: string): number[] | null {
  let value = address.toLowerCase().replace(/^\[|\]$/g, '');
  if (!value || value.includes('%')) return null;
  if (value.includes('.')) {
    const lastColon = value.lastIndexOf(':');
    if (lastColon === -1) return null;
    const octets = parseIpv4Octets(value.slice(lastColon + 1));
    if (!octets) return null;
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    value = `${value.slice(0, lastColon + 1)}${hi}:${lo}`;
  }
  const halves = value.split('::');
  if (halves.length > 2) return null;
  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const out: number[] = [];
    for (const part of side.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
      out.push(Number.parseInt(part, 16));
    }
    return out;
  };
  const left = parseSide(halves[0]);
  if (!left) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const right = parseSide(halves[1]);
  if (!right) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function blockedIpv6Hextets(h: number[]) {
  const zeroPrefix = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0;
  if (zeroPrefix && h[4] === 0 && h[5] === 0) return true;
  if (zeroPrefix && h[4] === 0 && h[5] === 0xffff) return true;
  if (zeroPrefix && h[4] === 0xffff && h[5] === 0) return true;
  if (h[0] === 0x0064 && h[1] === 0xff9b && ((h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) || h[2] === 0x0001)) return true;
  if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) return true;
  if (h[0] === 0x2001 && (h[1] === 0 || (h[1] === 2 && h[2] === 0) || h[1] === 0x0db8)) return true;
  if (h[0] === 0x2002) return true;
  if ((h[0] & 0xfe00) === 0xfc00) return true;
  if ((h[0] & 0xffc0) === 0xfe80 || (h[0] & 0xffc0) === 0xfec0) return true;
  if ((h[0] & 0xff00) === 0xff00) return true;
  return false;
}

function normalizeHostname(value: string) {
  return value.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
}

function blockedIp(address: string) {
  const value = normalizeHostname(address);
  if (!value) return true;
  if (blockedIpv4(value)) return true;
  if (value.includes(':')) {
    const hextets = parseIpv6Hextets(value);
    return hextets ? blockedIpv6Hextets(hextets) : true;
  }
  return false;
}

export function assertSafeHttpsUrl(value: string, purpose = 'URL') {
  const url = new URL(value);
  const hostname = normalizeHostname(url.hostname);
  if (url.protocol !== 'https:') throw new Error(`${purpose} must use HTTPS.`);
  if (
    !url.username &&
    !url.password &&
    hostname &&
    !blockedNames.has(hostname) &&
    !hostname.endsWith('.localhost') &&
    !hostname.endsWith('.local') &&
    !hostname.endsWith('.internal') &&
    !blockedIp(hostname)
  ) {
    return url;
  }
  throw new Error(`${purpose} cannot target credentials, loopback, private, link-local, or reserved hosts.`);
}

export async function assertSafeRemoteUrl(value: string, purpose = 'URL') {
  const url = assertSafeHttpsUrl(value, purpose);
  const hostname = normalizeHostname(url.hostname);
  if (parseIpv4Octets(hostname) || hostname.includes(':')) return url;
  const answers = await Promise.all(['A', 'AAAA'].map(async (type) => {
    const response = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=${type}`, { headers: { accept: 'application/dns-json' }, redirect: 'manual', signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`${purpose} DNS validation returned HTTP ${response.status}.`);
    const payload = await response.json() as { Answer?: Array<{ type?: number; data?: string }> };
    return (payload.Answer || []).filter((answer) => answer.type === 1 || answer.type === 28).map((answer) => answer.data || '');
  }));
  const addresses = answers.flat().filter(Boolean);
  if (!addresses.length) throw new Error(`${purpose} hostname did not resolve to a public IP address.`);
  if (addresses.some(blockedIp)) throw new Error(`${purpose} hostname resolves to a private, link-local, or reserved address.`);
  return url;
}

export function safeInternalRedirectPath(value: string | null | undefined, fallback = '/dashboard') {
  if (typeof value !== 'string' || !value || value.length > 2048) return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\') || /[\u0000-\u001f\u007f]/.test(value)) {
    return fallback;
  }
  try {
    const parsed = new URL(value, 'https://dashloom.invalid');
    if (parsed.origin !== 'https://dashloom.invalid') return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
