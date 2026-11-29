'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';

export function CloudflarePagesForm({ products }: { products: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage('Validating Pages Read access and project…');
    const response = await fetch('/api/connectors/cloudflare/pages', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))),
    });
    const result = (await response.json()) as { error?: string; mapping?: { projectName: string } };
    setPending(false);
    setMessage(result.error || `${result.mapping?.projectName || 'Pages project'} connected.`);
    if (response.ok) {
      (event.target as HTMLFormElement).reset();
      router.refresh();
    }
  }
  async function sync() {
    setPending(true);
    setMessage('Syncing bounded Pages deployment evidence…');
    const response = await fetch('/api/sync/cloudflare-pages', { method: 'POST' });
    const result = (await response.json()) as { error?: string; written?: number };
    setPending(false);
    setMessage(result.error || `${result.written || 0} Pages metric points synchronized.`);
    if (response.ok) router.refresh();
  }
  return (
    <form className="connector-form" onSubmit={connect}>
      <div className="settings-grid">
        <label>
          Connection name
          <input name="displayName" required placeholder="Acme Cloudflare Pages" />
        </label>
        <label>
          Account ID
          <input
            name="accountId"
            required
            minLength={20}
            maxLength={32}
            placeholder="Cloudflare account ID"
          />
        </label>
        <label>
          Pages Read token
          <input
            name="apiToken"
            required
            type="password"
            autoComplete="new-password"
            minLength={20}
            placeholder="Pages Read API token"
          />
        </label>
        <label>
          Product
          <select name="productId" required disabled={!products.length}>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Pages project name
          <input name="projectName" required placeholder="my-pages-project" />
        </label>
      </div>
      <footer>
        <small>
          Use account-level Pages Read only. Dashloom discards environment variables, commit content, URLs,
          logs, and build configuration; only deployment time, environment, skip flag, and outcome are
          normalized.
        </small>
        <div>
          <button className="app-secondary" type="button" disabled={pending} onClick={sync}>
            Sync Pages
          </button>
          <button className="app-primary" disabled={pending || !products.length}>
            {pending ? 'Working…' : 'Connect Pages'}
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
