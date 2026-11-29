type Envelope = { version: 1; iv: string; ciphertext: string };

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string) {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function parseEncryptionSecrets(primary: string | undefined, previous?: string | undefined): string[] {
  if (!primary || primary.length < 32) {
    throw new Error('CREDENTIALS_ENCRYPTION_KEY must contain at least 32 characters.');
  }
  const secrets = [primary];
  if (previous) {
    for (const candidate of previous.split(',')) {
      const value = candidate.trim();
      if (!value) continue;
      if (value.length < 32) {
        throw new Error(
          'Every key in CREDENTIALS_ENCRYPTION_KEY_PREVIOUS must contain at least 32 characters.',
        );
      }
      if (!secrets.includes(value)) secrets.push(value);
    }
  }
  return secrets;
}

async function importAesKey(secret: string) {
  if (!secret || secret.length < 32) {
    throw new Error('CREDENTIALS_ENCRYPTION_KEY must contain at least 32 characters.');
  }
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(secret));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptSecretWithKey(value: string, context: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(context) },
    await importAesKey(secret),
    encoder.encode(value),
  );
  return JSON.stringify({
    version: 1,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  } satisfies Envelope);
}

export async function decryptSecretWithKeys(
  envelope: string,
  context: string,
  secrets: string[],
): Promise<{ plaintext: string; usedKeyIndex: number }> {
  if (!secrets.length) {
    throw new Error('CREDENTIALS_ENCRYPTION_KEY must contain at least 32 characters.');
  }
  const parsed = JSON.parse(envelope) as Envelope;
  if (parsed.version !== 1) throw new Error('Unsupported encrypted credential version.');
  const iv = base64ToBytes(parsed.iv);
  const ciphertext = base64ToBytes(parsed.ciphertext);
  const additionalData = encoder.encode(context);
  let lastError: unknown;
  for (let index = 0; index < secrets.length; index += 1) {
    try {
      const plaintext = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv, additionalData },
        await importAesKey(secrets[index]),
        ciphertext,
      );
      return { plaintext: decoder.decode(plaintext), usedKeyIndex: index };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Unable to decrypt credential envelope.');
}

export async function reencryptSecretWithKeys(
  envelope: string,
  context: string,
  secrets: string[],
): Promise<{ envelope: string; rotated: boolean }> {
  const result = await decryptSecretWithKeys(envelope, context, secrets);
  if (result.usedKeyIndex === 0) return { envelope, rotated: false };
  return {
    envelope: await encryptSecretWithKey(result.plaintext, context, secrets[0]),
    rotated: true,
  };
}
