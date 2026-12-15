'use client';

import { useLocalDates } from '@/app/use-local-dates';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';

type KeyRow = {
  id: string;
  productId: string | null;
  name: string;
  tokenPrefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};
type SkillRow = {
  id: string;
  name: string;
  slug: string;
  version: string;
  basePreset: string;
  enabled: boolean;
};
export function DeveloperControls({ keys, skills }: { keys: KeyRow[]; skills: SkillRow[] }) {
  const router = useRouter();
  const { dateTime } = useLocalDates();
  const [message, setMessage] = useState('');
  const [secret, setSecret] = useState('');
  const [pending, setPending] = useState(false);
  async function createKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setSecret('');
    const response = await fetch('/api/ingestion-keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: form.get('name') }),
    });
    const result = (await response.json()) as { error?: string; key?: { token: string } };
    setPending(false);
    setMessage(result.error || 'Key created. Copy it now; it will not be shown again.');
    if (result.key) setSecret(result.key.token);
    if (response.ok) {
      (event.target as HTMLFormElement).reset();
      router.refresh();
    }
  }
  async function installSkill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    const response = await fetch('/api/agent-skills', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        slug: form.get('slug'),
        name: form.get('name'),
        version: form.get('version'),
        basePreset: form.get('basePreset'),
        instructions: form.get('instructions'),
        requiredMetrics: String(form.get('requiredMetrics'))
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      }),
    });
    const result = (await response.json()) as { error?: string };
    setPending(false);
    setMessage(result.error || 'Agent skill installed and will be snapshotted into matching analysis runs.');
    if (response.ok) {
      (event.target as HTMLFormElement).reset();
      router.refresh();
    }
  }
  async function revokeKey(id: string) {
    setPending(true);
    const response = await fetch(`/api/ingestion-keys?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    const result = (await response.json()) as { error?: string };
    setPending(false);
    setMessage(result.error || 'Ingestion key revoked.');
    if (response.ok) router.refresh();
  }
  async function disableSkill(id: string) {
    setPending(true);
    const response = await fetch(`/api/agent-skills?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    const result = (await response.json()) as { error?: string };
    setPending(false);
    setMessage(result.error || 'Agent skill disabled.');
    if (response.ok) router.refresh();
  }
  return (
    <div className="developer-stack">
      <div className="settings-grid developer-controls">
        <form className="connector-form" onSubmit={createKey}>
          <h2>Workspace-wide ingestion key</h2>
          <label>
            Key name
            <input name="name" required placeholder="Trusted multi-product ETL" />
          </label>
          <footer>
            <small>
              Advanced: this write-only key can send metrics for every product. Prefer a product-scoped key
              from Data sources.
            </small>
            <button className="app-primary" disabled={pending}>
              Create workspace key
            </button>
          </footer>
          {secret && (
            <div className="invite-output">
              <strong>Copy once</strong>
              <input readOnly value={secret} onFocus={(event) => event.currentTarget.select()} />
            </div>
          )}
        </form>
        <form className="connector-form" onSubmit={installSkill}>
          <h2>Install an agent skill</h2>
          <div className="settings-grid">
            <label>
              Slug
              <input name="slug" required pattern="[a-z][a-z0-9-]{1,63}" placeholder="saas-unit-economics" />
            </label>
            <label>
              Name
              <input name="name" required placeholder="SaaS Unit Economics" />
            </label>
            <label>
              Version
              <input name="version" required defaultValue="1.0.0" />
            </label>
            <label>
              Base analyst
              <select name="basePreset" defaultValue="revenue_analyst">
                <option value="portfolio_analyst">Portfolio</option>
                <option value="revenue_analyst">Revenue</option>
                <option value="seo_growth_analyst">SEO Growth</option>
                <option value="operations_analyst">Operations</option>
                <option value="client_reporting_analyst">Client Reporting</option>
              </select>
            </label>
          </div>
          <label>
            Required metrics
            <input name="requiredMetrics" placeholder="mrr,churn_rate,paid_users" />
          </label>
          <label>
            Analysis guidance
            <textarea
              name="instructions"
              required
              minLength={10}
              rows={5}
              placeholder="Prioritize sustainable MRR growth and flag churn changes above two percentage points."
            />
          </label>
          <footer>
            <small>Skill guidance cannot override evidence citation and safety rules.</small>
            <button className="app-primary" disabled={pending}>
              Install skill
            </button>
          </footer>
        </form>
      </div>
      {secret && (
        <div className="invite-output">
          <strong>Copy this key now</strong>
          <input readOnly value={secret} onFocus={(event) => event.currentTarget.select()} />
        </div>
      )}
      {message && (
        <p className="form-message" role="status">
          {message}
        </p>
      )}
      <section className="app-panel extension-list">
        <div className="panel-title">
          <div>
            <span>INSTALLED EXTENSIONS</span>
            <h2>
              {keys.filter((key) => !key.revokedAt).length} keys ·{' '}
              {skills.filter((skill) => skill.enabled).length} skills
            </h2>
          </div>
        </div>
        {keys.map((key) => (
          <article className="report-row report-row-action" key={key.id}>
            <div>
              <strong>{key.name}</strong>
              <small>
                {key.tokenPrefix}… · {key.lastUsedAt ? `last used ${dateTime(key.lastUsedAt)}` : 'never used'}
              </small>
            </div>
            <span>{key.productId ? 'product key' : 'workspace key'}</span>
            <b data-status={key.revokedAt ? 'attention' : 'connected'}>
              {key.revokedAt ? 'revoked' : 'active'}
            </b>
            <button
              type="button"
              className="report-deliver"
              disabled={pending || Boolean(key.revokedAt)}
              onClick={() => revokeKey(key.id)}
            >
              Revoke
            </button>
          </article>
        ))}
        {skills.map((skill) => (
          <article className="report-row report-row-action" key={skill.id}>
            <div>
              <strong>{skill.name}</strong>
              <small>
                {skill.slug}@{skill.version} · {skill.basePreset}
              </small>
            </div>
            <span>agent skill</span>
            <b data-status={skill.enabled ? 'connected' : 'attention'}>{skill.enabled ? 'active' : 'off'}</b>
            <button
              type="button"
              className="report-deliver"
              disabled={pending || !skill.enabled}
              onClick={() => disableSkill(skill.id)}
            >
              Disable
            </button>
          </article>
        ))}
      </section>
    </div>
  );
}
