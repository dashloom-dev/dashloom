'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';

export function VercelForm({ products }: { products: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage('Validating Vercel project access…');
    const response = await fetch('/api/connectors/vercel', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))),
    });
    const result = (await response.json()) as { error?: string; connector?: { project: string } };
    setPending(false);
    setMessage(result.error || `${result.connector?.project || 'Project'} connected.`);
    if (response.ok) {
      (event.target as HTMLFormElement).reset();
      router.refresh();
    }
  }
  async function sync() {
    setPending(true);
    setMessage('Syncing Vercel deployment health…');
    const response = await fetch('/api/sync/vercel', { method: 'POST' });
    const result = (await response.json()) as { error?: string; written?: number };
    setPending(false);
    setMessage(result.error || `${result.written || 0} Vercel metric points synchronized.`);
    if (response.ok) router.refresh();
  }
  return (
    <form className="connector-form" onSubmit={connect}>
      <div className="settings-grid">
        <label>
          Connection name
          <input name="displayName" required placeholder="Acme Vercel" />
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
          Vercel project ID or name
          <input name="project" required placeholder="my-project" />
        </label>
        <label>
          Team ID (optional)
          <input name="teamId" placeholder="team_…" />
        </label>
        <label>
          Access Token
          <input
            name="token"
            type="password"
            autoComplete="new-password"
            required
            minLength={20}
            placeholder="Vercel access token"
          />
        </label>
      </div>
      <footer>
        <small>
          Use a token scoped to the personal account or Team that owns the project. Dashloom reads project
          metadata and recent deployment summaries only.
        </small>
        <div>
          <button className="app-secondary" type="button" disabled={pending} onClick={sync}>
            Sync Vercel
          </button>
          <button className="app-primary" disabled={pending || !products.length}>
            {pending ? 'Working…' : 'Connect Vercel'}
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
