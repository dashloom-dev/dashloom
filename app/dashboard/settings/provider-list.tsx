'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConfirmDialog } from '../confirm-dialog';

type Provider = {
  id: string;
  displayName: string;
  provider: string;
  model: string;
  mode: string;
  status: string;
};

export function ProviderList({ providers, canManage }: { providers: Provider[]; canManage: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [disableTarget, setDisableTarget] = useState<Provider | null>(null);

  async function disable(provider: Provider) {
    setPending(provider.id);
    const response = await fetch(`/api/ai/providers?id=${encodeURIComponent(provider.id)}`, {
      method: 'DELETE',
    });
    const result = (await response.json()) as { error?: string };
    setPending(null);
    setDisableTarget(null);
    setMessage(result.error || 'Provider disabled and stored credential removed.');
    if (response.ok) router.refresh();
  }

  return (
    <>
      {providers.map((provider) => (
        <article className="report-row report-row-action" key={provider.id}>
          <div>
            <strong>{provider.displayName}</strong>
            <small>
              {provider.provider} · {provider.model}
            </small>
          </div>
          <span>{provider.mode}</span>
          <b data-status={provider.status}>{provider.status}</b>
          <button
            type="button"
            className="report-deliver"
            disabled={!canManage || provider.status === 'disabled' || pending === provider.id}
            onClick={() => setDisableTarget(provider)}
          >
            {pending === provider.id ? 'Removing…' : provider.status === 'disabled' ? 'Removed' : 'Disable'}
          </button>
        </article>
      ))}
      {!providers.length && (
        <div className="panel-empty">
          <p>
            No model is connected. API keys will be encrypted at rest and never returned by read endpoints.
          </p>
        </div>
      )}
      {message && (
        <p className="form-message" role="status">
          {message}
        </p>
      )}

      <ConfirmDialog
        open={Boolean(disableTarget)}
        eyebrow="DISABLE AI PROVIDER"
        title={disableTarget ? `Disable ${disableTarget.displayName}?` : ''}
        description="Disable this AI provider and permanently remove its stored credential? Historical run snapshots remain auditable."
        confirmLabel={disableTarget && pending === disableTarget.id ? 'Removing…' : 'Disable'}
        cancelLabel="Cancel"
        tone="danger"
        pending={Boolean(disableTarget && pending === disableTarget.id)}
        onConfirm={() => {
          if (disableTarget) void disable(disableTarget);
        }}
        onCancel={() => {
          if (!pending) setDisableTarget(null);
        }}
      />
    </>
  );
}
