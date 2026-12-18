import { authPool, authTransaction } from '../lib/v2/runtime.ts';
import { reconcileSubscriptions } from '../lib/v2/subscription.ts';

if (!process.env.MEDBOOK_V2_AUTH_DATABASE_URL) throw new Error('V2 auth database URL is required');
const count = await authTransaction(reconcileSubscriptions);
console.log(`Reconciled ${count} V2 subscriptions`);
await authPool().end();
