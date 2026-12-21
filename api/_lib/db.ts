import { neon } from '@neondatabase/serverless';
import { Pool, type PoolClient } from 'pg';

export type Sql = ReturnType<typeof neon>;

type PgQuery = {
  execute(client: Pool | PoolClient): Promise<unknown[]>;
  then<TResult1 = unknown[], TResult2 = never>(
    onfulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2>;
};

const pools = new Map<string, Pool>();

function poolFor(url: string): Pool {
  const existing = pools.get(url);
  if (existing) return existing;

  const sslmode = new URL(url).searchParams.get('sslmode')?.toLowerCase();
  const pool = new Pool({
    connectionString: url,
    max: 10,
    ...(sslmode === 'require' ? { ssl: { rejectUnauthorized: false } } : {}),
  });
  pool.on('error', () => console.error('PostgreSQL pool idle client error.'));
  pools.set(url, pool);
  return pool;
}

function pgSql(url: string): Sql {
  const pool = poolFor(url);
  const query = (text: string, values: unknown[] = []): PgQuery => {
    const execute = async (client: Pool | PoolClient) => {
      const result = await client.query(text, values as any[]);
      return result.rows;
    };
    return {
      execute,
      then(resolve, reject) {
        return execute(pool).then(resolve, reject);
      },
    };
  };

  const sql = {
    query,
    async transaction(queries: unknown[]) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const results: unknown[] = [];
        for (const item of queries) {
          const query = item as PgQuery | null;
          results.push(query && typeof query.execute === 'function' ? await query.execute(client) : await item);
        }
        await client.query('COMMIT');
        return results;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  };

  return sql as unknown as Sql;
}

function isNeonUrl(url: string): boolean {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return hostname === 'neon.tech' || hostname.endsWith('.neon.tech');
  } catch {
    return false;
  }
}

export function createSql(url: string): Sql {
  if (process.env.DB_DRIVER !== 'pg' && isNeonUrl(url)) return neon(url);
  return pgSql(url);
}

export async function closeSqlPools(): Promise<void> {
  const activePools = Array.from(pools.values());
  pools.clear();
  await Promise.all(activePools.map((pool) => pool.end()));
}
