import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decryptSecretWithKeys,
  encryptSecretWithKey,
  parseEncryptionSecrets,
  reencryptSecretWithKeys,
} from '../lib/crypto-core.ts';
import { timingSafeEqualString, verifyBearerSecret } from '../lib/timing-safe.ts';

const OLD_KEY = 'old-secret-key-with-at-least-32-chars!!';
const NEW_KEY = 'new-secret-key-with-at-least-32-chars!!';

test('AES-GCM encryption binds AAD context and supports multi-key rotation', async () => {
  const envelope = await encryptSecretWithKey('sk_live_secret_123', 'connector:ws1:conn1', OLD_KEY);

  await assert.rejects(() => decryptSecretWithKeys(envelope, 'connector:ws2:conn1', [OLD_KEY]));
  await assert.rejects(() => decryptSecretWithKeys(envelope, 'connector:ws1:conn1', [NEW_KEY]));

  const rotatedSecrets = parseEncryptionSecrets(NEW_KEY, OLD_KEY);
  const decrypted = await decryptSecretWithKeys(envelope, 'connector:ws1:conn1', rotatedSecrets);
  assert.equal(decrypted.plaintext, 'sk_live_secret_123');
  assert.equal(decrypted.usedKeyIndex, 1);

  const reencrypted = await reencryptSecretWithKeys(envelope, 'connector:ws1:conn1', rotatedSecrets);
  assert.equal(reencrypted.rotated, true);

  const afterRotation = await decryptSecretWithKeys(reencrypted.envelope, 'connector:ws1:conn1', [NEW_KEY]);
  assert.equal(afterRotation.plaintext, 'sk_live_secret_123');
  assert.equal(afterRotation.usedKeyIndex, 0);

  const secondPass = await reencryptSecretWithKeys(
    reencrypted.envelope,
    'connector:ws1:conn1',
    rotatedSecrets,
  );
  assert.equal(secondPass.rotated, false);
});

test('parseEncryptionSecrets validates minimum lengths', () => {
  assert.throws(() => parseEncryptionSecrets('too-short'));
  assert.throws(() => parseEncryptionSecrets(NEW_KEY, 'short-old-key'));
  assert.deepEqual(parseEncryptionSecrets(NEW_KEY, ` ${OLD_KEY} , ${NEW_KEY} `), [NEW_KEY, OLD_KEY]);
});

test('constant-time string and bearer comparison handle matches and mismatches safely', async () => {
  assert.equal(await timingSafeEqualString('cron-secret-value', 'cron-secret-value'), true);
  assert.equal(await timingSafeEqualString('cron-secret-value', 'cron-secret-other'), false);
  assert.equal(await timingSafeEqualString('short', 'much-longer-secret'), false);

  assert.equal(await verifyBearerSecret('Bearer my-secret', 'my-secret'), true);
  assert.equal(await verifyBearerSecret('Basic my-secret', 'my-secret'), false);
  assert.equal(await verifyBearerSecret('Bearer wrong', 'my-secret'), false);
  assert.equal(await verifyBearerSecret('Bearer anything', undefined), false);
  assert.equal(await verifyBearerSecret(null, 'my-secret'), false);
});
