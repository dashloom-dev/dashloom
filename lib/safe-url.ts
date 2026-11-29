const blockedNames = new Set(['localhost', 'localhost.localdomain', 'metadata.google.internal']);

function blockedIpv4Octets(a: number, b: number, c: number, d: number) {
  if (![a, b, c, d].every((part) => Number.isInteger(part) && part >= 0 && part <= 255)) return false;
  return (
    a === 0 ||
    a === 10 ||
    (a === 100 && b >= 64 && b <= 127) ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function parseIpv4Octets(hostname: string): [number, number, number, number] | null {
  const parts = hostname.split('.');
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part))) return null;
  const octets = parts.map(Number) as [number, number, number, number];
  if (octets.some((part) => part < 0 || part > 255)) return null;
  return octets;
}

function blockedIpv4(hostname: string) {
  const octets = parseIpv4Octets(hostname);
  return octets ? blockedIpv4Octets(octets[0], octets[1], octets[2], octets[3]) : false;
}

function parseIpv6Section(section: string): number[] | null {
  if (!section) return [];
  const rawParts = section.split(':');
  const groups: number[] = [];
  for (let index = 0; index < rawParts.length; index += 1) {
    const part = rawParts[index];
    if (!part) return null;
    if (part.includes('.')) {
      if (index !== rawParts.length - 1) return null;
      const ipv4 = parseIpv4Octets(part);
      if (!ipv4) return null;
      groups.push((ipv4[0] << 8) | ipv4[1], (ipv4[2] << 8) | ipv4[3]);
      continue;
    }
    if (!/^[0-9a-f]{1,4}$/i.test(part)) return null;
    groups.push(Number.parseInt(part, 16));
  }
  return groups;
}

export function parseIpv6Groups(address: string): number[] | null {
  const normalized = address.toLowerCase().replace(/^\[|\]$/g, '');
  if (!normalized || normalized.includes('%') || !normalized.includes(':')) return null;
  const doubleColonParts = normalized.split('::');
  if (doubleColonParts.length > 2) return null;
  if (doubleColonParts.length === 1) {
    const groups = parseIpv6Section(normalized);
    return groups && groups.length === 8 ? groups : null;
  }
  const [leftText, rightText] = doubleColonParts;
  if (leftText.includes('.')) return null;
  const left = parseIpv6Section(leftText);
  const right = parseIpv6Section(rightText);
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...Array.from({ length: missing }, () => 0), ...right];
}

function blockedIpv6Groups(groups: number[]) {
  const prefixZero =
    groups[0] === 0 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0 && groups[4] === 0;
  // ::/128 (unspecified), ::1/128 (loopback), and deprecated ::/96 IPv4-compatible addresses
  if (prefixZero && groups[5] === 0) return true;
  // ::ffff:0:0/96 (IPv4-mapped IPv6)
  if (prefixZero && groups[5] === 0xffff) {
    return blockedIpv4Octets(groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff);
  }
  // ::ffff:0:0:0/96 (IPv4-translated)
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0xffff &&
    groups[5] === 0
  ) {
    return true;
  }
  // 64:ff9b::/96 and 64:ff9b:1::/48 (NAT64)
  if (
    groups[0] === 0x0064 &&
    groups[1] === 0xff9b &&
    (groups[2] === 0x0001 || (groups[2] === 0 && groups[3] === 0 && groups[4] === 0 && groups[5] === 0))
  ) {
    return true;
  }
  // 100::/64 (discard-only)
  if (groups[0] === 0x0100 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0) return true;
  // fc00::/7 (ULA)
  if ((groups[0] & 0xfe00) === 0xfc00) return true;
  // fe80::/10 (link-local) and fec0::/10 (deprecated site-local)
  if ((groups[0] & 0xffc0) === 0xfe80 || (groups[0] & 0xffc0) === 0xfec0) return true;
  // ff00::/8 (multicast)
  if ((groups[0] & 0xff00) === 0xff00) return true;
  // 2001:db8::/32 (documentation), 2001::/32 (Teredo), 2001:2::/48 (BMWG), 2001:10::/28 (ORCHID)
  if (
    groups[0] === 0x2001 &&
    (groups[1] === 0x0db8 || groups[1] === 0x0000 || groups[1] === 0x0002 || (groups[1] & 0xfff0) === 0x0010)
  ) {
    return true;
  }
  // 2002::/16 (6to4): block embedded non-public IPv4
  if (groups[0] === 0x2002) {
    return blockedIpv4Octets(groups[1] >> 8, groups[1] & 0xff, groups[2] >> 8, groups[2] & 0xff);
  }
  return false;
}

function blockedIp(address: string) {
  const value = address.toLowerCase().replace(/^\[|\]$/g, '');
  if (blockedIpv4(value)) return true;
  if (value.includes(':')) {
    const groups = parseIpv6Groups(value);
    return groups ? blockedIpv6Groups(groups) : true;
  }
  return false;
}

export function assertSafeHttpsUrl(value: string, purpose = 'URL') {
  const url = new URL(value);
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (url.protocol !== 'https:') throw new Error(`${purpose} must use HTTPS.`);
  if (
    !url.username &&
    !url.password &&
    !blockedNames.has(hostname) &&
    !hostname.endsWith('.localhost') &&
    !blockedIp(hostname)
  )
    return url;
  throw new Error(`${purpose} cannot target credentials, loopback, private, link-local, or reserved hosts.`);
}

export async function assertSafeRemoteUrl(value: string, purpose = 'URL', fetcher: typeof fetch = fetch) {
  const url = assertSafeHttpsUrl(value, purpose);
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (/^[\d.]+$/.test(hostname) || hostname.includes(':')) return url;
  const answers = await Promise.all(
    ['A', 'AAAA'].map(async (type) => {
      const response = await fetcher(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=${type}`,
        {
          headers: { accept: 'application/dns-json' },
          redirect: 'manual',
          signal: AbortSignal.timeout(5000),
        },
      );
      if (!response.ok) throw new Error(`${purpose} DNS validation returned HTTP ${response.status}.`);
      const payload = (await response.json()) as { Answer?: Array<{ type?: number; data?: string }> };
      return (payload.Answer || [])
        .filter((answer) => answer.type === 1 || answer.type === 28)
        .map((answer) => answer.data || '');
    }),
  );
  const addresses = answers.flat().filter(Boolean);
  if (!addresses.length) throw new Error(`${purpose} hostname did not resolve to a public IP address.`);
  if (addresses.some(blockedIp))
    throw new Error(`${purpose} hostname resolves to a private, link-local, or reserved address.`);
  return url;
}

export async function assertSafeAiProviderBaseUrl(
  value: string,
  purpose = 'Provider base URL',
  fetcher: typeof fetch = fetch,
) {
  if (
    process.env.NODE_ENV !== 'production' &&
    /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/.test(value)
  ) {
    return new URL(value);
  }
  return assertSafeRemoteUrl(value, purpose, fetcher);
}
