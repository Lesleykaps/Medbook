import {
  mobileConfig,
  mobileProvider,
} from "../lib/booking/mobile-provider.mjs";
const eligible = `FROM appointment_notifications n JOIN appointments a USING(workspace_id,reference)
  JOIN schedule_slots s ON s.id=a.slot_id JOIN patient_preferences pref ON (pref.workspace_id,pref.account_id)=(a.workspace_id,a.patient_id)
  JOIN accounts patient ON (patient.workspace_id,patient.id)=(a.workspace_id,a.patient_id)
  JOIN patient_channel_permissions c ON (c.workspace_id,c.account_id)=(a.workspace_id,a.patient_id)
  WHERE n.workspace_id=$1 AND c.channel=ANY($2::text[]) AND c.state='enabled' AND c.phone=pref.phone AND patient.disabled_at IS NULL
  AND n.channel='in_app' AND n.status='delivered' AND n.due_at BETWEEN greatest(c.updated_at,now()-interval '1 day') AND now()
  AND n.revision=a.revision AND medbook_current_notice(n.kind,a.status,s.starts_at,a.request_deadline)`;
/** @param {import("pg").Pool} pool @param {Record<string,string|undefined>} env @param {typeof fetch} [fetcher] @param {string|null} [workspace] */
export async function runMobileDeliveries(
  pool,
  env,
  fetcher = fetch,
  workspace = null,
) {
  const config = mobileConfig(env);
  if (!config || (workspace && config.workspace !== workspace)) return;
  const scope = [config.workspace, Object.keys(config.templates)];
  await pool.query(
    `UPDATE mobile_deliveries SET state='uncertain',checked_at=now() WHERE workspace_id=$1 AND
    ((state='dispatching' AND attempted_at<now()-interval '2 minutes') OR (state='accepted' AND attempted_at<now()-interval '7 days'))`,
    [config.workspace],
  );
  const pending = await pool.query(
    `SELECT notice_id,channel,provider_id FROM mobile_deliveries WHERE workspace_id=$1
    AND state='accepted' AND checked_at<now()-interval '5 minutes' ORDER BY checked_at LIMIT 10`,
    [config.workspace],
  );
  for (const row of pending.rows) {
    const outcome = await mobileProvider(
      config,
      row.channel,
      null,
      row.provider_id,
      fetcher,
    ).catch(() => ({ state: "accepted" }));
    await pool.query(
      "UPDATE mobile_deliveries SET state=$3,checked_at=now() WHERE notice_id=$1 AND channel=$2 AND state='accepted'",
      [row.notice_id, row.channel, outcome.state],
    );
  }
  for (let i = 0; i < 10; i++) {
    const client = await pool.connect();
    let job;
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
        ["mobile-budget/" + config.workspace],
      );
      const used = await client.query(
        `SELECT count(*)::int used FROM mobile_deliveries WHERE workspace_id=$1
        AND attempted_at>=(date_trunc('month',now() AT TIME ZONE 'Africa/Harare') AT TIME ZONE 'Africa/Harare')`,
        [config.workspace],
      );
      if (used.rows[0].used < config.cap) {
        const candidate = await client.query(
          "SELECT n.id,c.channel " +
            eligible +
            `
          AND NOT EXISTS(SELECT FROM mobile_deliveries m WHERE (m.notice_id,m.channel)=(n.id,c.channel))
          ORDER BY n.due_at,n.id,c.channel LIMIT 1`,
          scope,
        );
        job = candidate.rows[0];
        if (job)
          await client.query(
            "INSERT INTO mobile_deliveries(notice_id,workspace_id,channel,state) VALUES ($1,$2,$3,'dispatching')",
            [job.id, config.workspace, job.channel],
          );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    if (!job) break;
    // Commit the claim before any network I/O. An ambiguous response goes to manual review, never a second POST.
    const current = await pool.query(
      "SELECT c.phone " + eligible + " AND n.id=$3 AND c.channel=$4",
      [...scope, job.id, job.channel],
    );
    const outcome = current.rowCount
      ? await mobileProvider(
          config,
          job.channel,
          current.rows[0].phone,
          null,
          fetcher,
        ).catch(() => ({ state: "uncertain", id: null }))
      : { state: "suppressed", id: null };
    await pool.query(
      "UPDATE mobile_deliveries SET state=$3,provider_id=$4,checked_at=now() WHERE notice_id=$1 AND channel=$2 AND state='dispatching'",
      [job.id, job.channel, outcome.state, outcome.id],
    );
  }
}
