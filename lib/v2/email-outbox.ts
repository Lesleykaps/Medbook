import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Pool, type PoolClient } from "pg";

let pool: Pool | undefined;
export function mailerPool() {
  const connectionString = process.env.MEDBOOK_V2_MAILER_DATABASE_URL;
  if (!connectionString) throw new Error("Restricted V2 mailer database is not configured");
  return pool ??= new Pool({connectionString,max:2});
}

export type EmailSource = "booking" | "verification" | "billing" | "payment" | "reminder";
export async function enqueueEmail(c: PoolClient, sourceKind: EmailSource, sourceId: string,
  recipient: string, subject: string, body: string) {
  await c.query(`INSERT INTO medbook_v2.email_outbox(source_kind,source_id,recipient_email,subject,body)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
    [sourceKind,sourceId,recipient.toLowerCase(),subject,body]);
}

type Message = { id: string; recipient_email: string; subject: string; body: string; attempts: number };
const delays = [60,300,900,3600,14400];
async function send(message: Message) {
  if (process.env.MEDBOOK_V2_EMAIL_MODE === "preview" && process.env.NODE_ENV !== "production") {
    const directory = path.resolve(".medbook/v2-mail");
    await mkdir(directory,{recursive:true,mode:0o700});
    try { await writeFile(path.join(directory,`${message.id}.txt`),
      `To: ${message.recipient_email}\nSubject: ${message.subject}\n\n${message.body}`,{flag:"wx",mode:0o600}); }
    catch (error) { if (!(error && typeof error === "object" && "code" in error && error.code === "EEXIST")) throw error; }
    return { ok:true, status:200, id:`preview-${message.id}` };
  }
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MEDBOOK_V2_EMAIL_FROM;
  if (!key || !from) throw new Error("V2 transactional email is not configured");
  const response = await fetch("https://api.resend.com/emails",{
    method:"POST",signal:AbortSignal.timeout(8000),
    headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json",
      "Idempotency-Key":`medbook-v2-${message.id}`},
    body:JSON.stringify({from,to:[message.recipient_email],subject:message.subject,text:message.body}),
  });
  const payload = response.ok ? await response.json().catch(()=>({})) as {id?:string} : {};
  return {ok:response.ok && typeof payload.id === "string",status:response.status,id:payload.id};
}

export async function deliverPendingEmails(pool: Pool, limit = 20, onlyIds?: string[]) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Invalid mail batch size");
  if (!(process.env.MEDBOOK_V2_EMAIL_MODE === "preview" && process.env.NODE_ENV !== "production") &&
    (!process.env.RESEND_API_KEY || !process.env.MEDBOOK_V2_EMAIL_FROM))
    throw new Error("V2 transactional email is not configured");
  const due = await pool.query<{id:string}>(`SELECT id FROM medbook_v2.email_outbox
    WHERE status='pending' AND next_attempt_at<=now() AND ($2::uuid[] IS NULL OR id=ANY($2))
    ORDER BY next_attempt_at,id LIMIT $1`,[limit,onlyIds ?? null]);
  const totals = {sent:0,retrying:0,failed:0};
  for (const {id} of due.rows) {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const row = await c.query<Message>(`SELECT id,recipient_email,subject,body,attempts FROM medbook_v2.email_outbox
        WHERE id=$1 AND status='pending' AND next_attempt_at<=now() FOR UPDATE SKIP LOCKED`,[id]);
      if (!row.rowCount) { await c.query("COMMIT"); continue; }
      let outcome: {ok:boolean;status:number;id?:string};
      try { outcome = await send(row.rows[0]); }
      catch { outcome = {ok:false,status:0}; }
      if (outcome.ok) {
        await c.query(`UPDATE medbook_v2.email_outbox SET status='sent',attempts=attempts+1,
          provider_id=$2,last_http_status=$3,sent_at=now() WHERE id=$1`,[id,outcome.id,outcome.status]);
        const previousEvent = await c.query<{delivery_status:string;occurred_at:Date}>(`SELECT delivery_status,occurred_at
          FROM medbook_v2.email_delivery_events WHERE provider_id=$1 ORDER BY occurred_at DESC LIMIT 1`,[outcome.id]);
        if (previousEvent.rowCount) await c.query(`UPDATE medbook_v2.email_outbox
          SET delivery_status=$2,delivery_event_at=$3 WHERE id=$1`,
          [id,previousEvent.rows[0].delivery_status,previousEvent.rows[0].occurred_at]);
        totals.sent++;
      } else {
        const attempts = row.rows[0].attempts+1;
        const permanent = attempts>=6 || (outcome.status>=400 && outcome.status<500 && ![409,429].includes(outcome.status));
        await c.query(`UPDATE medbook_v2.email_outbox SET status=$2,attempts=$3,
          next_attempt_at=now()+make_interval(secs=>$4),last_http_status=$5 WHERE id=$1`,
          [id,permanent?"failed":"pending",attempts,delays[Math.min(attempts-1,delays.length-1)],outcome.status || null]);
        totals[permanent?"failed":"retrying"]++;
      }
      await c.query("COMMIT");
    } catch (error) { await c.query("ROLLBACK"); throw error; }
    finally { c.release(); }
  }
  return totals;
}
