import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { connectorAccounts, productConnectorMappings, products } from '@/db/schema';
import { recordAuditEvent } from '@/lib/audit';
import { createAuth } from '@/lib/auth';
import { encryptSecret } from '@/lib/crypto';
import { validateVercelCredentials } from '@/lib/vercel-connector';
import { getPrimaryWorkspace } from '@/lib/workspaces';

const input = z.object({
  displayName: z.string().trim().min(2).max(80),
  token: z.string().trim().min(20).max(500),
  project: z.string().trim().min(1).max(100),
  teamId: z.string().trim().max(100).optional(),
  productId: z.string().uuid(),
});
export async function POST(request: Request) {
  const session = await createAuth().api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const workspace = await getPrimaryWorkspace(session.user.id);
  if (!workspace) return NextResponse.json({ error: 'Workspace not found' }, { status: 404 });
  if (!['owner', 'admin'].includes(workspace.role))
    return NextResponse.json({ error: 'Owner or admin access required' }, { status: 403 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid Vercel connection' },
      { status: 400 },
    );
  const [product] = await getDb()
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.id, parsed.data.productId), eq(products.workspaceId, workspace.id)))
    .limit(1);
  if (!product) return NextResponse.json({ error: 'Product not found in this workspace' }, { status: 404 });
  let validated: Awaited<ReturnType<typeof validateVercelCredentials>>;
  try {
    validated = await validateVercelCredentials(parsed.data.token, parsed.data.project, parsed.data.teamId);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Vercel validation failed' },
      { status: 422 },
    );
  }
  const db = getDb();
  const [existing] = await db
    .select()
    .from(connectorAccounts)
    .where(
      and(
        eq(connectorAccounts.workspaceId, workspace.id),
        eq(connectorAccounts.provider, 'vercel'),
        eq(connectorAccounts.externalAccountId, validated.accountId),
      ),
    )
    .limit(1);
  const connectorId = existing?.id || crypto.randomUUID();
  const encryptedCredentials = await encryptSecret(
    JSON.stringify({ token: parsed.data.token, teamId: validated.teamId }),
    `connector:${workspace.id}:${connectorId}`,
  );
  if (existing)
    await db
      .update(connectorAccounts)
      .set({
        displayName: parsed.data.displayName,
        encryptedCredentials,
        status: 'connected',
        lastCheckedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(connectorAccounts.id, connectorId), eq(connectorAccounts.workspaceId, workspace.id)));
  else
    await db.insert(connectorAccounts).values({
      id: connectorId,
      workspaceId: workspace.id,
      provider: 'vercel',
      externalAccountId: validated.accountId,
      displayName: parsed.data.displayName,
      encryptedCredentials,
      status: 'connected',
      lastCheckedAt: new Date().toISOString(),
    });
  await db
    .delete(productConnectorMappings)
    .where(
      and(
        eq(productConnectorMappings.workspaceId, workspace.id),
        eq(productConnectorMappings.productId, product.id),
        eq(productConnectorMappings.source, 'vercel'),
      ),
    );
  await db.insert(productConnectorMappings).values({
    id: crypto.randomUUID(),
    workspaceId: workspace.id,
    productId: product.id,
    connectorAccountId: connectorId,
    source: 'vercel',
    resourceId: validated.projectId,
    resourceLabel: validated.projectName,
    configurationJson: JSON.stringify({ teamId: validated.teamId }),
    enabled: true,
  });
  await recordAuditEvent({
    workspaceId: workspace.id,
    actorUserId: session.user.id,
    action: 'connector.vercel_connected',
    targetType: 'connector',
    targetId: connectorId,
    metadata: {
      productId: product.id,
      projectId: validated.projectId,
      teamScoped: Boolean(validated.teamId),
    },
  });
  return NextResponse.json(
    {
      connector: {
        id: connectorId,
        displayName: parsed.data.displayName,
        project: validated.projectName,
        teamScoped: Boolean(validated.teamId),
        status: 'connected',
      },
    },
    { status: 201 },
  );
}
