import { env } from 'cloudflare:workers';
import {
  decryptSecretWithKeys,
  encryptSecretWithKey,
  parseEncryptionSecrets,
  reencryptSecretWithKeys,
} from './crypto-core';

export {
  decryptSecretWithKeys,
  encryptSecretWithKey,
  parseEncryptionSecrets,
  reencryptSecretWithKeys,
} from './crypto-core';

function runtimeSecrets() {
  return parseEncryptionSecrets(env.CREDENTIALS_ENCRYPTION_KEY, env.CREDENTIALS_ENCRYPTION_KEY_PREVIOUS);
}

export async function encryptSecret(value: string, context: string) {
  const [primary] = runtimeSecrets();
  return encryptSecretWithKey(value, context, primary);
}

export async function decryptSecret(envelope: string, context: string) {
  const result = await decryptSecretWithKeys(envelope, context, runtimeSecrets());
  return result.plaintext;
}

export async function reencryptSecret(envelope: string, context: string) {
  return reencryptSecretWithKeys(envelope, context, runtimeSecrets());
}
