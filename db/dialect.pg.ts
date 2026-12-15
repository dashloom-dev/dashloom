import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';

export function jsonText(column: SQLWrapper, key: string): SQL<string | null> {
  if (!/^[a-z][a-z0-9_]*$/.test(key)) throw new Error('Unsafe JSON key.');
  return sql<
    string | null
  >`case when ${column} is null or ${column} = '' then null else (${column}::jsonb ->> ${key}) end`;
}

export function dashboardCurrency(column: SQLWrapper) {
  const code = sql`case when ${column} is json object then (${column}::json ->> 'currency') end`;
  return sql<string>`case when ${code} ~ '^[A-Za-z]{3}$' then lower(${code}) else '' end`;
}
