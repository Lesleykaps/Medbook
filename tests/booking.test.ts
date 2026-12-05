import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Pool } from "pg";
import {
  actorFor,
  book,
  cancel,
  changePreviewRole,
  closePool,
  directoryFor,
  profileHours,
  slotsFor,
  newPreview,
  setBlocked,
  visitsFor,
  workspaceFor,
} from "../lib/booking/store";
import { directoryPage, directoryUrl, searchDoctors, searchFields } from "../lib/booking/search";
import type { Actor } from "../lib/booking/types";
const sql = new Pool({ connectionString: process.env.DATABASE_URL });
after(async () => {
  await closePool();
  await sql.end();
});
test("one durable appointment and fee are identical across all three authorized views", async () => {
  const token = await newPreview(),
    patient = (await actorFor(token))!;
  const [visit] = await visitsFor(patient);
  assert.equal(visit.reference, "MB-2048");
  assert.equal(visit.payment, "due");
  assert.equal(visit.amount_cents, 3500);
  for (const role of ["doctor", "admin"] as const) {
    await changePreviewRole(token, role);
    const actor = (await actorFor(token))!;
    assert.equal(actor.role, role);
    assert.deepEqual(await visitsFor(actor), [visit]);
  }
  assert.equal(await actorFor("made-up"), null);
});
test("patient and doctor reads and writes are scoped to their identity and workspace", async () => {
  const first = (await actorFor(await newPreview()))!,
    other = (await actorFor(await newPreview()))!;
  const slot = (await workspaceFor(other)).slots.find(
    (s) => s.state === "open",
  )!;
  await assert.rejects(book(first, slot.id, "dr-tendai-moyo"));
  await sql.query(
    "INSERT INTO accounts VALUES ($1,'second-patient','patient','Second patient'), ($1,'second-doctor','doctor','Second doctor')",
    [first.workspace],
  );
  const secondPatient: Actor = { ...first, account: "second-patient" },
    secondDoctor: Actor = {
      ...first,
      account: "second-doctor",
      role: "doctor",
    };
  assert.deepEqual(await visitsFor(secondPatient), []);
  assert.deepEqual(await visitsFor(secondDoctor), []);
  await assert.rejects(cancel(secondPatient, "MB-2048"));
  const ownSlot = (await workspaceFor(first)).slots.find(
    (s) => s.state === "open",
  )!;
  await assert.rejects(setBlocked(secondDoctor, ownSlot.id, true));
  await assert.rejects(setBlocked(first, ownSlot.id, true));
  await assert.rejects(book(secondDoctor, ownSlot.id, "dr-tendai-moyo"));
  assert.deepEqual(
    (await visitsFor(other)).map((v) => v.reference),
    ["MB-2048"],
  );
});
test("simultaneous attempts reserve once, cancellation reopens the slot, doctor blocks are respected", async () => {
  const token = await newPreview(),
    patient = (await actorFor(token))!;
  const slot = (await workspaceFor(patient)).slots.find(
    (s) => s.state === "open",
  )!;
  const results = await Promise.allSettled([
    book(patient, slot.id, "dr-tendai-moyo"),
    book(patient, slot.id, "dr-tendai-moyo"),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const ref = (
    results.find(
      (r) => r.status === "fulfilled",
    ) as PromiseFulfilledResult<string>
  ).value;
  await changePreviewRole(token, "doctor");
  const doctor = (await actorFor(token))!;
  await assert.rejects(setBlocked(doctor, slot.id, true));
  assert.equal(
    (await visitsFor(doctor)).find((v) => v.reference === ref)?.slot_id,
    slot.id,
  );
  await cancel(patient, ref);
  assert.equal(
    (await visitsFor(doctor)).find((v) => v.reference === ref)?.payment,
    "void",
  );
  assert.equal(
    (await workspaceFor(patient)).slots.find((s) => s.id === slot.id)?.state,
    "open",
  );
  await setBlocked(doctor, slot.id, true);
  await assert.rejects(book(patient, slot.id, "dr-tendai-moyo"));
  await setBlocked(doctor, slot.id, false);
  assert.notEqual(await book(patient, slot.id, "dr-tendai-moyo"), ref);
});

test("a directory booking uses the chosen clinician, service and fee in each dashboard", async () => {
  const token = await newPreview(),
    patient = (await actorFor(token))!;
  const directory = await directoryFor(patient);
  assert.equal(directory.length, 8);
  assert.equal(new Set(directory.map((p) => p.slug)).size, 8);
  assert.equal(
    searchDoctors(directory, searchFields({ speciality: "general" })).length,
    2,
  );
  const [dentist] = searchDoctors(
    directory,
    searchFields({ q: "dental", city: "Harare", speciality: "dentistry" }),
  );
  assert.equal(dentist.slug, "dr-farai-mutasa");
  assert.equal(
    searchDoctors(directory, searchFields({ q: "dental", city: "Mutare" }))
      .length,
    0,
  );
  assert.deepEqual(await directoryFor(patient, dentist.slug), [dentist]);
  const slot = (
    await slotsFor(patient, dentist.doctor_id, dentist.visit_type_id)
  ).find((s) => s.state === "open")!;
  await assert.rejects(book(patient, slot.id, "dr-tendai-moyo"));
  const reference = await book(patient, slot.id, dentist.slug);
  const visit = (await visitsFor(patient)).find(
    (v) => v.reference === reference,
  )!;
  assert.equal(visit.booking_source, "online");
  assert.equal(visit.doctor, dentist.doctor);
  assert.equal(visit.clinic, dentist.clinic);
  assert.equal(visit.amount_cents, dentist.fee_cents);
  assert.equal(visit.payment, "due");
  assert.equal(visit.starts_at, slot.starts_at);
  assert.notEqual(
    (await directoryFor(patient, dentist.slug))[0].next_open,
    slot.starts_at,
  );
  await changePreviewRole(token, "doctor", reference);
  const doctor = (await actorFor(token))!;
  assert.equal(doctor.account, dentist.doctor_id);
  assert.deepEqual(await visitsFor(doctor), [visit]);
  await assert.rejects(slotsFor(doctor, "doctor"));
  await changePreviewRole(token, "admin", reference);
  assert.deepEqual(
    (await visitsFor((await actorFor(token))!)).find(
      (v) => v.reference === reference,
    ),
    visit,
  );
  const foreign = await newPreview();
  await assert.rejects(changePreviewRole(foreign, "doctor", reference));
  await cancel(patient, reference);
  assert.equal(
    (await directoryFor(patient, dentist.slug))[0].next_open,
    slot.starts_at,
  );
});

test("directory upgrades retain existing bookings and doctor-blocked hours", async () => {
  const token = await newPreview(),
    patient = (await actorFor(token))!;
  const initial = await visitsFor(patient);
  await changePreviewRole(token, "doctor");
  const actor = (await actorFor(token))!;
  const slot = (await workspaceFor(actor)).slots.find(
    (s) => s.state === "open",
  )!;
  await setBlocked(actor, slot.id, true);
  await sql.query("SELECT seed_demo_directory($1)", [actor.workspace]);
  assert.deepEqual(await visitsFor(actor), initial);
  assert.equal(
    (await workspaceFor(actor)).slots.find((s) => s.id === slot.id)?.state,
    "blocked",
  );
  assert.equal((await directoryFor(patient)).length, 8);
});

test("doctor discovery links preserve only directory context and valid pages", () => {
  const fields = searchFields({ q: " Harare ", speciality: "general", sort: "fee", notes: "private", next: "//example.com" });
  assert.equal(directoryUrl(fields, directoryPage("2"), "dr-tendai-moyo", true),
    "/doctors/dr-tendai-moyo/book?q=Harare&speciality=general-practice&sort=fee&page=2");
  assert.equal(directoryPage("-3"), 1);
  assert.equal(directoryPage("1.5"), 1);
  assert.equal(directoryPage("1e50"), 1);
  assert.equal(directoryUrl(searchFields({ sort: "unknown" })), "/doctors");
});

test("patients see only their clinic's hours and confirm the fee they reviewed", async () => {
  const patient = (await actorFor(await newPreview()))!;
  const other = (await actorFor(await newPreview()))!;
  const [profile] = await directoryFor(patient, "dr-tendai-moyo");
  const scoped = [patient.workspace, profile.doctor_id];
  await sql.query("DELETE FROM weekly_hours WHERE workspace_id=$1 AND doctor_id=$2", scoped);
  assert.deepEqual(await profileHours(patient, profile.doctor_id), []);
  assert.ok((await profileHours(other, profile.doctor_id)).length > 0);
  const [slot] = (await slotsFor(patient, profile.doctor_id, profile.visit_type_id)).filter(s => s.state === "open");
  const before = await visitsFor(patient);
  await assert.rejects(book(patient, slot.id, profile.slug, undefined, undefined, profile.fee_cents + 1), /fee changed/);
  assert.deepEqual(await visitsFor(patient), before);
  assert.equal((await slotsFor(patient, profile.doctor_id)).find(s => s.id === slot.id)?.state, "open");
  await book(patient, slot.id, profile.slug, undefined, undefined, profile.fee_cents);
  assert.equal((await visitsFor(patient)).length, before.length + 1);
});
