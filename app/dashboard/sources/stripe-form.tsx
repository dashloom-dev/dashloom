'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';

export function StripeForm({ products }: { products: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage('Validating read-only Stripe access…');
    const response = await fetch('/api/connectors/stripe', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))),
    });
    const result = (await response.json()) as { error?: string; connector?: { currency: string } };
    setPending(false);
    setMessage(
      result.error ||
        `Stripe connected in ${result.connector?.currency?.toUpperCase() || 'the account default currency'}.`,
    );
    if (response.ok) {
      (event.target as HTMLFormElement).reset();
      router.refresh();
    }
  }
  async function sync() {
    setPending(true);
    setMessage('Syncing Stripe revenue and subscription evidence…');
    const response = await fetch('/api/sync/stripe', { method: 'POST' });
    const result = (await response.json()) as { error?: string; written?: number };
    setPending(false);
    setMessage(result.error || `${result.written || 0} Stripe metric points synchronized.`);
    if (response.ok) router.refresh();
  }
  return (
    <form className="connector-form" onSubmit={connect}>
      <div className="settings-grid">
        <label>
          Connection name
          <input name="displayName" required placeholder="Acme Stripe" />
        </label>
        <label>
          Product
          <select name="productId" required disabled={!products.length}>
            {products.map((product) => (
              <option value={product.id} key={product.id}>
                {product.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Restricted API Key
          <input
            name="apiKey"
            type="password"
            autoComplete="new-password"
            required
            minLength={20}
            placeholder="rk_live_…"
          />
        </label>
      </div>
      <footer>
        <small>
          Use a restricted server key with read access to Account, Balance transactions, and Subscriptions.
          Only the account default currency is imported.
        </small>
        <div>
          <button className="app-secondary" type="button" disabled={pending} onClick={sync}>
            Sync Stripe
          </button>
          <button className="app-primary" disabled={pending || !products.length}>
            {pending ? 'Working…' : 'Connect Stripe'}
          </button>
        </div>
      </footer>
      {message && (
        <p className="form-message" role="status">
          {message}
        </p>
      )}
    </form>
  );
}
