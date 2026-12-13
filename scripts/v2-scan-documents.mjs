import pg from 'pg';
import { scanPendingDocuments } from '../lib/v2/scan-worker.ts';

const connectionString = process.env.MEDBOOK_V2_SCANNER_DATABASE_URL;
if (!connectionString) throw new Error('Restricted V2 scanner database URL is required');
const pool = new pg.Pool({ connectionString, max: 2 });
try {
  const result = await scanPendingDocuments(pool);
  console.log(`V2 document scan: ${result.clean} clean, ${result.rejected} rejected, ${result.quarantined} quarantined`);
  if (result.quarantined) process.exitCode = 2;
} finally { await pool.end(); }
