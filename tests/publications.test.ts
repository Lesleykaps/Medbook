import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { closePool, db, transaction } from "../lib/booking/database";
import { provisionClinic } from "../lib/booking/provision";
import { book, cancel, directoryFor, slotsFor } from "../lib/booking/store";
import type { Actor } from "../lib/booking/types";
import {
  publicationMode,
  publishedBookingTarget,
  publishedProfiles,
} from "../lib/discovery/publications";
import roster from "../scripts/pilot-clinic.example.json";

after(closePool);
async function fixture() {
  const ws = randomUUID(),
    clinicKey = "clinic-" + randomUUID();
  await transaction(async (client) => {
    await provisionClinic(client, {
      ...roster,
      workspace: ws,
      members: roster.members.map((m) => ({
        ...m,
        email: m.id + "." + ws + "@example.test",
      })),
    });
  });
  const actor: Actor = {
    workspace: ws,
    account: "patient",
    role: "patient",
    name: "Fictional patient",
    demo: false,
  };
  return { ws, clinicKey, actor };
}
async function approveClinic(ws: string, key: string) {
  await db().query(
    `INSERT INTO clinic_publications(workspace_id,clinic_id,slug,approved_name,approved_city,approval_reference,approved_at,expires_at,review_fixture)
    SELECT workspace_id,id,$2,name,city,'test-only clinic decision',now(),now()+interval '7 days',true FROM clinics WHERE workspace_id=$1`,
    [ws, key],
  );
}
async function approveProvider(ws: string) {
  await db().query(
    `INSERT INTO provider_publications(workspace_id,clinic_id,doctor_id,slug,approved_fields,approval_reference,approved_at,expires_at)
    SELECT workspace_id,clinic_id,doctor_id,'public-doctor',fields,'test-only provider decision',now(),now()+interval '7 days' FROM directory_publication_facts WHERE workspace_id=$1`,
    [ws],
  );
}

test("guest reads need both approvals and never expose private account, offering or appointment identifiers", async () => {
  const { ws, clinicKey, actor } = await fixture();
  const visible = () => publishedProfiles("review", clinicKey);
  assert.deepEqual(await visible(), []);
  await approveClinic(ws, clinicKey);
  assert.deepEqual(await visible(), []);
  await approveProvider(ws);
  assert.equal((await publishedProfiles("published", clinicKey)).length, 0);
  const [p] = await visible();
  assert.equal(p.slug, "public-doctor");
  assert.deepEqual(
    Object.keys(p).sort(),
    [
      "biography",
      "booking_mode",
      "request_hours",
      "city",
      "clinic",
      "clinic_key",
      "currency",
      "discipline",
      "doctor",
      "fee_cents",
      "languages",
      "minutes",
      "next_open",
      "portrait",
      "qualifications",
      "slug",
      "speciality",
      "visit",
    ].sort(),
  );
  assert.equal(p.booking_mode,"instant");
  await db().query("UPDATE doctor_calendars SET booking_mode='request' WHERE workspace_id=$1",[ws]);
  const [requestProfile] = await visible();
  assert.equal(requestProfile.booking_mode,"request");assert.equal(requestProfile.request_hours,24);
  const [privateProfile] = await directoryFor(actor);
  assert.equal(privateProfile.booking_mode,requestProfile.booking_mode);
  const next = (
    await slotsFor(
      actor,
      privateProfile.doctor_id,
      privateProfile.visit_type_id,
    )
  ).find((s) => s.state === "open")!;
  assert.equal(p.next_open, next.starts_at);
  const ref = await book(
    actor,
    next.id,
    privateProfile.slug,
    undefined,
    undefined,
    p.fee_cents,
  );
  assert.notEqual((await visible())[0].next_open, p.next_open);
  await cancel(actor, ref);
  assert.equal((await visible())[0].next_open, p.next_open);
  assert.equal(
    (await publishedBookingTarget("review", clinicKey, p.slug, ws))
      ?.private_slug,
    privateProfile.slug,
  );
  assert.equal(
    (await publishedBookingTarget("review", clinicKey, p.slug, randomUUID()))
      ?.private_slug,
    null,
  );
});

test("revocation, expiry and edited public fields hide an offering on browse and booking reads", async () => {
  const { ws, clinicKey } = await fixture();
  await approveClinic(ws, clinicKey);
  await approveProvider(ws);
  for (const table of ["clinic_publications", "provider_publications"]) {
    await db().query(
      "UPDATE " + table + " SET withdrawn_at=now() WHERE workspace_id=$1",
      [ws],
    );
    assert.deepEqual(await publishedProfiles("review", clinicKey), []);
    assert.equal(
      await publishedBookingTarget("review", clinicKey, "public-doctor", ws),
      null,
    );
    await db().query(
      "UPDATE " +
        table +
        " SET withdrawn_at=NULL,approved_at=now()-interval '8 days',expires_at=now()-interval '1 day' WHERE workspace_id=$1",
      [ws],
    );
    assert.deepEqual(await publishedProfiles("review", clinicKey), []);
    await db().query(
      "UPDATE " +
        table +
        " SET approved_at=now(),expires_at=now()+interval '1 day' WHERE workspace_id=$1",
      [ws],
    );
  }
  await db().query(
    "UPDATE clinics SET name=name||' changed' WHERE workspace_id=$1",
    [ws],
  );
  assert.deepEqual(await publishedProfiles("review", clinicKey), []);
  await db().query("UPDATE clinics SET name=$2 WHERE workspace_id=$1", [
    ws,
    roster.clinic,
  ]);
  assert.equal((await publishedProfiles("review", clinicKey)).length, 1);
  await db().query(
    "UPDATE visit_types SET fee_cents=fee_cents+100 WHERE workspace_id=$1",
    [ws],
  );
  assert.deepEqual(await publishedProfiles("review", clinicKey), []);
  assert.equal(
    await publishedBookingTarget("review", clinicKey, "public-doctor", ws),
    null,
  );
});

test("same provider permalink segment at two clinics resolves only in the chosen workspace", async () => {
  const a = await fixture(),
    b = await fixture();
  for (const f of [a, b]) {
    await approveClinic(f.ws, f.clinicKey);
    await approveProvider(f.ws);
  }
  assert.equal(
    (await publishedProfiles("review", a.clinicKey, "public-doctor"))[0]
      .clinic_key,
    a.clinicKey,
  );
  assert.equal(
    (await publishedBookingTarget("review", b.clinicKey, "public-doctor", a.ws))
      ?.private_slug,
    null,
  );
  assert.equal(
    (await publishedBookingTarget("review", b.clinicKey, "public-doctor", b.ws))
      ?.private_slug,
    roster.doctor.slug,
  );
  assert.equal(
    await publishedBookingTarget("off", a.clinicKey, "public-doctor", a.ws),
    null,
  );
});

test("fixture publication requires loopback review mode", (t) => {
  const prev = process.env.MEDBOOK_DIRECTORY_PUBLICATIONS;
  t.after(() => {
    if (prev === undefined) delete process.env.MEDBOOK_DIRECTORY_PUBLICATIONS;
    else process.env.MEDBOOK_DIRECTORY_PUBLICATIONS = prev;
  });
  process.env.MEDBOOK_DIRECTORY_PUBLICATIONS = "review";
  assert.equal(publicationMode(false), "off");
  assert.equal(publicationMode(true), process.env.VERCEL ? "off" : "review");
  delete process.env.MEDBOOK_DIRECTORY_PUBLICATIONS;
  assert.equal(publicationMode(true), "off");
});


test("medical aid filters use reviewed practice declarations and withdraw with the listing", async () => {
  const {searchFields,searchDoctors,resultsUrl}=await import("../lib/booking/search");
  const {ws,clinicKey}=await fixture();
  await approveClinic(ws,clinicKey);
  await approveProvider(ws);
  const author=randomUUID(),reviewer=randomUUID();
  await db().query("INSERT INTO platform_operators(id,name,email,password_hash,totp_encrypted) SELECT id,'Fictional reviewer',id::text||'@example.test','unused','unused' FROM unnest($1::uuid[]) id",[[author,reviewer]]);
  await db().query("INSERT INTO platform_faq_revisions(workspace_id,clinic_id,topic,answer,author) SELECT workspace_id,id,'medical_aid','Fictional Aid, Fictional Cover',$2 FROM clinics WHERE workspace_id=$1",[ws,author]);
  assert.ok(!(await publishedProfiles("review",clinicKey))[0].medical_aid);
  await db().query("UPDATE platform_faq_revisions SET state='published',reviewed_by=$2,reviewed_at=now() WHERE workspace_id=$1 AND topic='medical_aid'",[ws,reviewer]);
  const rows=await publishedProfiles("review",clinicKey);
  assert.deepEqual(rows[0].medical_aid,["Fictional Aid","Fictional Cover"]);
  assert.ok(rows[0].aid_confirmed);
  const fields=searchFields({language:rows[0].languages[0],aid:"Fictional Aid",maxFee:"1000",when:"week"});
  assert.equal(searchDoctors(rows,fields).length,1);
  assert.match(resultsUrl(fields,1,"public"),/aid=Fictional/);
  assert.equal(searchDoctors(rows,{...fields,maxFee:"0"}).length,0);
  assert.equal(searchDoctors(rows,{...fields,aid:"No such plan"}).length,0);
  await db().query("UPDATE clinic_publications SET withdrawn_at=now() WHERE workspace_id=$1",[ws]);
  assert.deepEqual(await publishedProfiles("review",clinicKey),[]);
});
