const encoder = new TextEncoder();

export async function timingSafeEqualString(actual: string, expected: string): Promise<boolean> {
  const [actualDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(actual)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  const left = new Uint8Array(actualDigest);
  const right = new Uint8Array(expectedDigest);
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left[index] ^ right[index];
  }
  return diff === 0;
}

export async function verifyBearerSecret(
  authorizationHeader: string | null,
  expectedSecret: string | undefined,
): Promise<boolean> {
  if (!expectedSecret || !authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
    return false;
  }
  const token = authorizationHeader.slice('Bearer '.length);
  return timingSafeEqualString(token, expectedSecret);
}
