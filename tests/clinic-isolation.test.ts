import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { Pool } from "pg";
import {
  closePool,
  db as fixture,
  transaction as seed,
} from "../lib/booking/database";
import {
  db as clinicDb,
  transaction,
  withClinicSession,
} from "../lib/booking/clinic-database";
import { newSession, endSession } from "../lib/booking/identity";
import {
  issuePatientSignup,
  claimPatientSignup,
} from "../lib/booking/patient-registration";
import {
  selectPatientClinic,
  patientClinics,
} from "../lib/booking/patient-clinics";
import { actorFor, book, cancel, slotsFor, visitsFor } from "../lib/booking/store";
import { dailyExport } from "../lib/practice/diary";
import { practiceBookingLinks } from "../lib/practice/booking-links";
import { invoiceDocument } from "../lib/billing/read";
import { runBookingJobs } from "../scripts/booking-worker.mjs";
import { registrationClinic } from "./fixtures/registration-clinic";

after(closePool);
const denied = { code: "42501" };

test("clinic isolation on the actual non-owner PostgreSQL login", async (t) => {
  const [north, south] = await Promise.all([
    registrationClinic("Fictional North Rooms", "Dr. North"),
    registrationClinic("Fictional South Rooms", "Dr. South"),
  ]);
  async function register(clinic: typeof north, name: string) {
    const email = randomUUID() + "@example.test";
    const link = (await issuePatientSignup(email, clinic.path, "review"))!;
    return (await claimPatientSignup(
      link.code,
      name,
      randomUUID() + " Test",
      "review",
    ))!;
  }
  // The daily export below expects both South appointments on the same Harare
  // day, not whichever open slots happen to follow the runner's current hour.
  const harareDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Harare", year: "numeric", month: "2-digit", day: "2-digit" });
  const rehearsalDay = harareDate.format(new Date(Date.now() + 3 * 86_400_000));
  async function reserve(token: string) {
    const actor = (await actorFor(token))!;
    return withClinicSession(token, async () => {
      const slot = (await slotsFor(actor, "clinician")).find(
        (s) =>
          s.state === "open" &&
          harareDate.format(new Date(s.starts_at)) === rehearsalDay,
      );
      assert.ok(slot, "expected a fixture appointment on the Harare rehearsal day");
      const ref = await book(actor, slot.id, "selected-doctor");
      return { ref, day: rehearsalDay, actor };
    });
  }
  const patient = await register(north, "Fictional Shared Patient");
  const first = await reserve(patient.token);
  const other = await reserve(
    (await register(south, "Fictional Different Patient")).token,
  );
  const joined = (await selectPatientClinic(patient.token, {
    booking: south.path,
    mode: "review",
  }))!;
  const second = await reserve(joined.token);
  const participants = [
    {
      clinic: north,
      foreign: south,
      own: [first.ref],
      hidden: [second.ref, other.ref],
      day: first.day,
    },
    {
      clinic: south,
      foreign: north,
      own: [second.ref, other.ref],
      hidden: [first.ref],
      day: second.day,
    },
  ];
  const invoices = new Map<string, string>();
  for (const { clinic } of participants) {
    const number = await seed(async (c) => {
      await c.query(
        "INSERT INTO practice_subscriptions(workspace_id,plan_version,term_kind,period_start) VALUES($1,'clinic-1','active',now()) ON CONFLICT DO NOTHING",
        [clinic.workspace],
      );
      const {
        rows: [invoice],
      } = await c.query(
        "INSERT INTO billing_invoices(workspace_id,plan_version,issued_by,bill_to,total_cents,currency,request_key) VALUES($1,'clinic-1','coordinator',$2,6000,'USD',$3) RETURNING number",
        [clinic.workspace, clinic.clinic, randomUUID()],
      );
      await c.query(
        "INSERT INTO billing_invoice_items VALUES($1,1,$2,1,6000)",
        [invoice.number, clinic.clinic],
      );
      return String(invoice.number);
    });
    invoices.set(clinic.workspace, number);
  }

  await t.test(
    "every private base table readable by a clinic has row security",
    async () => {
      const pool = new Pool({
        connectionString: process.env.MEDBOOK_CLINIC_DATABASE_URL,
      });
      try {
        const rows =
          await pool.query(`SELECT t.relname FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace
        WHERE n.nspname='public' AND t.relkind IN ('r','p') AND has_any_column_privilege(t.oid,'SELECT')
        AND NOT row_security_active(t.oid) ORDER BY t.relname`);
        assert.deepEqual(
          rows.rows.map((r) => r.relname),
          ["billing_plan_catalog", "billing_plan_versions"],
        );
      } finally {
        await pool.end();
      }
    },
  );

  for (const { clinic, foreign, own, hidden, day } of participants) {
    for (const role of ["admin", "doctor", "receptionist"] as const) {
      await t.test(
        clinic.clinic + " " + role + " reads, changes and exports",
        async () => {
          const account = clinic.members.find((m) => m.role === role)!.id;
          const { token } = await seed((c) =>
            newSession(c, {
              workspace_id: clinic.workspace,
              account_id: account,
              role,
            }),
          );
          const actor = (await actorFor(token))!;
          await withClinicSession(token, async () => {
            const links = await practiceBookingLinks(actor, "pilot-clinic", "", "review");
            assert.deepEqual(links.map((row) => "/clinics/" + row.clinic_key + "/" + row.slug + "/book"), [clinic.path]);
            await transaction(async (c) => {
              const identity = (
                await c.query(
                  "SELECT current_user,session_user, row_security_active('appointments') active",
                )
              ).rows[0];
              assert.equal(identity.current_user, "medbook_local_clinic");
              assert.equal(identity.session_user, identity.current_user);
              assert.equal(identity.active, true);
              for (const table of [
                "appointments",
                "payments",
                "appointment_detail",
                "appointment_agreements",
                "appointment_notifications",
                "patient_visit_rules",
                "clinic_patient_contacts",
                "practice_slot_options",
                "reserved_slots",
              ]) {
                const scope = await c.query(
                  "SELECT DISTINCT workspace_id FROM " + table,
                );
                assert.deepEqual(
                  scope.rows,
                  [{ workspace_id: clinic.workspace }],
                  table,
                );
              }
              for (const table of [
                "appointments",
                "payments",
                "appointment_detail",
              ]) {
                const rows = await c.query(
                  "SELECT reference FROM " + table + " ORDER BY reference",
                );
                assert.deepEqual(
                  rows.rows.map((r) => r.reference),
                  [...own].sort(),
                  table,
                );
              }
              assert.equal(
                (
                  await c.query(
                    "COPY (SELECT reference FROM appointments) TO STDOUT WITH CSV",
                  )
                ).rowCount,
                own.length,
              );
              assert.equal(
                (
                  await c.query(
                    "COPY (SELECT reference FROM appointment_detail WHERE workspace_id<>(SELECT workspace FROM medbook_session_actor())) TO STDOUT WITH CSV",
                  )
                ).rowCount,
                0,
              );
              if (role === "admin") {
                assert.deepEqual(
                  (
                    await c.query(
                      "SELECT invoice_number FROM billing_invoice_items",
                    )
                  ).rows,
                  [{ invoice_number: invoices.get(clinic.workspace) }],
                );
                assert.equal(
                  (
                    await c.query(
                      "UPDATE billing_invoice_items SET description='Changed' WHERE invoice_number=$1",
                      [invoices.get(foreign.workspace)],
                    )
                  ).rowCount,
                  0,
                );
              }
              assert.equal(
                (
                  await c.query(
                    "UPDATE appointments SET status='cancelled' WHERE reference=ANY($1)",
                    [hidden],
                  )
                ).rowCount,
                0,
              );
              assert.equal(
                (
                  await c.query("DELETE FROM payments WHERE workspace_id=$1", [
                    foreign.workspace,
                  ])
                ).rowCount,
                0,
              );
              assert.equal(
                (
                  await c.query(
                    "UPDATE appointments SET status=status WHERE reference=$1",
                    [own[0]],
                  )
                ).rowCount,
                1,
              );
            });
            // A valid foreign workspace and account still cannot be used to transfer or insert a row.
            await assert.rejects(
              clinicDb().query("UPDATE clinics SET workspace_id=$1", [
                foreign.workspace,
              ]),
              denied,
            );
            await assert.rejects(
              clinicDb().query(
                "INSERT INTO clinics(workspace_id,id,name,city) VALUES($1,'other-branch','Fictional','Harare')",
                [foreign.workspace],
              ),
              denied,
            );
            await assert.rejects(
              clinicDb().query("SELECT * FROM patient_login_scope"),
              denied,
            );
            await assert.rejects(
              clinicDb().query("SELECT token_hash FROM sessions"),
              denied,
            );
            await assert.rejects(
              clinicDb().query("SELECT password_hash FROM pilot_logins"),
              denied,
            );
            if (role === "admin") {
              assert.equal(
                (await invoiceDocument(actor, invoices.get(clinic.workspace)!))
                  ?.items[0].description,
                clinic.clinic,
              );
              assert.equal(
                await invoiceDocument(actor, invoices.get(foreign.workspace)!),
                null,
              );
            }
            for (const format of ["csv", "print"] as const) {
              const diary = await dailyExport(actor, { date: day }, format);
              assert.deepEqual(
                diary.rows.map((r) => r[1]).sort(),
                [...own].sort(),
                format,
              );
              assert.equal(diary.branch, clinic.clinic);
            }
          });
        },
      );
    }
  }

  await t.test(
    "verified patient switches both ways and sees only personal visits",
    async () => {
      assert.equal(await actorFor(patient.token), null);
      async function check(token: string, ref: string) {
        const actor = (await actorFor(token))!;
        await withClinicSession(token, async () => {
          assert.deepEqual(
            (await visitsFor(actor)).map((v) => v.reference),
            [ref],
          );
          assert.deepEqual(
            (await clinicDb().query("SELECT reference FROM appointment_detail"))
              .rows,
            [{ reference: ref }],
          );
          assert.deepEqual(
            (await patientClinics(actor)).map((c) => c.workspace).sort(),
            [north.workspace, south.workspace].sort(),
          );
          assert.deepEqual(
            (
              await clinicDb().query(
                "SELECT * FROM medbook_my_clinics($1,$2)",
                [other.actor.workspace, other.actor.account],
              )
            ).rows,
            [],
          );
        });
      }
      await check(joined.token, second.ref);
      const back = (await selectPatientClinic(joined.token, {
        workspace: north.workspace,
      }))!;
      assert.equal(await actorFor(joined.token), null);
      await check(back.token, first.ref);
      const again = (await selectPatientClinic(back.token, {
        workspace: south.workspace,
      }))!;
      await check(again.token, second.ref);
      await endSession(again.token);
      await withClinicSession(again.token, async () =>
        assert.equal(
          (await clinicDb().query("SELECT FROM appointments")).rowCount,
          0,
        ),
      );
    },
  );

  await t.test(
    "reused connection clears context after commit and rollback",
    async () => {
      const pool = new Pool({
        connectionString: process.env.MEDBOOK_CLINIC_DATABASE_URL,
        max: 1,
      });
      const client = await pool.connect();
      try {
        for (const [clinic, finish] of [
          [north, "COMMIT"],
          [south, "ROLLBACK"],
        ] as const) {
          const { token } = await seed((c) =>
            newSession(c, {
              workspace_id: clinic.workspace,
              account_id: "coordinator",
              role: "admin",
            }),
          );
          await client.query("BEGIN");
          await client.query(
            "SELECT set_config('medbook.session_token',$1,true)",
            [token],
          );
          assert.deepEqual(
            (
              await client.query(
                "SELECT DISTINCT workspace_id FROM appointments",
              )
            ).rows,
            [{ workspace_id: clinic.workspace }],
          );
          await client.query(finish);
          assert.equal(
            (await client.query("SELECT FROM appointments")).rowCount,
            0,
          );
        }
        await client.query(
          "SELECT set_config('medbook.workspace_id',$1,false)",
          [north.workspace],
        );
        assert.equal(
          (await client.query("SELECT FROM appointment_detail")).rowCount,
          0,
        );
        assert.equal(
          (
            await client.query(
              "SELECT pg_has_role(current_user,'medbook_service','MEMBER') OR pg_has_role(current_user,'medbook_worker','MEMBER') elevated",
            )
          ).rows[0].elevated,
          false,
        );
      } finally {
        client.release();
        await pool.end();
      }
    },
  );

  await t.test(
    "the dedicated reminder worker processes both clinics and cannot read login credentials",
    async () => {
      const worker = new Pool({
        connectionString: process.env.MEDBOOK_WORKER_DATABASE_URL,
      });
      try {
        for (const { clinic, own } of participants) {
          await fixture().query(
            "UPDATE appointment_notifications SET due_at=now()-interval '1 minute',next_attempt_at=now() WHERE workspace_id=$1 AND kind='reminder' AND channel='in_app'",
            [clinic.workspace],
          );
          await runBookingJobs(worker, {
            env: {
              NODE_ENV: "test",
              MEDBOOK_LOCAL_PREVIEW: "1",
              MEDBOOK_EMAIL_MODE: "preview",
            },
            workspace: clinic.workspace,
          });
          assert.deepEqual(
            (
              await fixture().query(
                "SELECT DISTINCT reference FROM appointment_notifications WHERE workspace_id=$1 AND kind='reminder' AND channel='in_app' AND status='delivered' ORDER BY reference",
                [clinic.workspace],
              )
            ).rows.map((r) => r.reference),
            [...own].sort(),
          );
        }
        await assert.rejects(
          worker.query("SELECT email FROM pilot_logins"),
          denied,
        );
      } finally {
        await worker.end();
      }
    },
  );
  await t.test("reception cancellation uses the restricted login and preserves branch boundaries", async () => {
    const { token } = await seed((c) => newSession(c, {
      workspace_id: north.workspace,
      account_id: "clerk",
      role: "receptionist",
    }));
    const actor = (await actorFor(token))!;
    const read = async (workspace: string, ref: string) =>
      (await fixture().query(
        "SELECT status,revision FROM appointments WHERE workspace_id=$1 AND reference=$2",
        [workspace, ref],
      )).rows[0];
    await seed(async (c) => {
      await c.query("INSERT INTO clinics(workspace_id,id,name,city) VALUES($1,'other-branch','Fictional second branch','Harare')", [north.workspace]);
      await c.query("UPDATE reception_assignments SET clinic_id='other-branch' WHERE workspace_id=$1 AND account_id='clerk'", [north.workspace]);
    });
    const before = await read(north.workspace, first.ref);
    await withClinicSession(token, async () => {
      await assert.rejects(
        cancel(actor, first.ref, before.revision, randomUUID(), "entry_correction"),
        /cannot be cancelled/,
      );
    });
    assert.deepEqual(await read(north.workspace, first.ref), before);
    await fixture().query("UPDATE reception_assignments SET clinic_id='pilot-clinic' WHERE workspace_id=$1 AND account_id='clerk'", [north.workspace]);
    assert.equal(before.status, "confirmed");
    const foreign = await read(south.workspace, other.ref);
    const key = randomUUID();
    await withClinicSession(token, async () => {
      const grants = (await clinicDb().query(
        "SELECT has_table_privilege('reception_scope','UPDATE') AS can_update",
      )).rows[0];
      assert.equal(grants.can_update, false);
      await assert.rejects(
        cancel(actor, other.ref, foreign.revision, randomUUID(), "entry_correction"),
        /cannot be cancelled/,
      );
      assert.equal(await cancel(actor, first.ref, before.revision, key, "entry_correction"), first.ref);
      assert.equal(await cancel(actor, first.ref, before.revision, key, "entry_correction"), first.ref);
    });
    assert.deepEqual(await read(north.workspace, first.ref), {
      status: "cancelled", revision: before.revision + 1,
    });
    assert.deepEqual(await read(south.workspace, other.ref), foreign);
    const reason = await fixture().query(
      "SELECT reason FROM reception_change_reasons WHERE workspace_id=$1 AND reference=$2",
      [north.workspace, first.ref],
    );
    assert.deepEqual(reason.rows, [{ reason: "entry_correction" }]);
    const payment = await fixture().query(
      "SELECT status FROM payments WHERE workspace_id=$1 AND reference=$2",
      [north.workspace, first.ref],
    );
    assert.deepEqual(payment.rows, [{ status: "void" }]);
    await endSession(token);
  });
});
