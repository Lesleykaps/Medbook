import { authPool, authTransaction } from '../lib/v2/runtime.ts';
import { expireRequests } from '../lib/v2/booking.ts';

if (!process.env.MEDBOOK_V2_AUTH_DATABASE_URL) throw new Error('V2 auth database URL is required');
await authTransaction(expireRequests);
console.log('Expired pending V2 appointment requests');
await authPool().end();
