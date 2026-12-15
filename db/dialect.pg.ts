import { getDb } from '@/db';
import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';

export function jsonText(column: SQLWrapper, key: string): SQL<string | null> {
  if (!/^[a-z][a-z0-9_]*$/.test(key)) throw new Error('Unsafe JSON key.');
  return sql<
    string | null
  >`case when ${column} is null or ${column} = '' then null else (${column}::jsonb ->> ${key}) end`;
}

// PostgreSQL added the IS JSON predicate in 16. Check once per server process
// so older Supabase projects never receive syntax their parser cannot read.
let supportsJsonPredicate: boolean | undefined;
export async function dashboardCurrency(column: SQLWrapper) {
  if (supportsJsonPredicate === undefined) {
    const [server] = await getDb()
      .select({ version: sql<string>`current_setting('server_version_num')` })
      .from(sql`(values (1)) as server(n)`);
    supportsJsonPredicate = Number(server.version) >= 160000;
  }
  const object = supportsJsonPredicate ? sql`${column} is json object` : sql`trim(${column}) like '{%}'`;
  const code = sql`case when ${object} then (${column}::json ->> 'currency') end`;
  return sql<string>`case when ${code} ~ '^[A-Za-z]{3}$' then lower(${code}) else '' end`;
}
