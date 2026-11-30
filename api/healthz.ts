import { neon } from '@neondatabase/serverless';

export default async function handler(_req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  const databaseUrl = process.env.DATABASE_URL;
  let database = 'not-configured';
  if (databaseUrl) {
    try {
      await neon(databaseUrl).query('SELECT 1');
      database = 'connected';
    } catch {
      database = 'error';
    }
  }
  return res.status(200).json({ status: 'ok', database, time: new Date().toISOString() });
}
