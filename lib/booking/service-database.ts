import type { PoolClient } from "pg";
import { poolFor, transactionOn } from "./database";

// Credential issuance, public directory projections and authenticated platform
// work have explicit authorization of their own and do not use a clinic session.
export const db = () => poolFor(process.env.MEDBOOK_SERVICE_DATABASE_URL);
export const transaction = <T>(fn: (client: PoolClient) => Promise<T>) =>
  transactionOn(db(), fn);
