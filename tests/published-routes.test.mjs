// The local launcher supplies a newly created, isolated database for this test.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import test from "node:test";
import next from "next";

const require = createRequire(import.meta.url);
const { closePool, db, transaction } = require("../lib/booking/database.ts");
const { provisionClinic } = require("../lib/booking/provision.ts");

test("new guest requests stop publishing withdrawn listings across every discovery route", async (t) => {
  assert.equal(
    process.env.MEDBOOK_TEST_DISCOVERY,
    "isolated",
    "Run npm run test:discovery after building the app.",
  );
  assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
  process.env.MEDBOOK_LOCAL_PREVIEW = "0";
  process.env.MEDBOOK_PUBLIC_ORIGIN = "https://directory.example.test";
  process.env.MEDBOOK_DIRECTORY_PUBLICATIONS = "published";
  delete process.env.MEDBOOK_PUBLIC_BOOKING;
  const ws = randomUUID();
  const roster = JSON.parse(
    await readFile(
      new URL("../scripts/pilot-clinic.example.json", import.meta.url),
      "utf8",
    ),
  );
  roster.workspace = ws;
  roster.clinic = "Fictional Publication Test Clinic";
  const slug = "example-practice",
    doctor = "example-doctor",
    clinicPath = "/clinics/" + slug,
    profilePath = clinicPath + "/" + doctor;
  await transaction(async (c) => {
    await provisionClinic(c, roster);
    await c.query(
      `INSERT INTO clinic_publications(workspace_id,clinic_id,slug,approved_name,approved_city,approval_reference,approved_at,expires_at)
      SELECT workspace_id,id,$2,name,city,'isolated test clinic',now(),now()+interval '1 day' FROM clinics WHERE workspace_id=$1`,
      [ws, slug],
    );
    await c.query(
      `INSERT INTO provider_publications(workspace_id,clinic_id,doctor_id,slug,approved_fields,approval_reference,approved_at,expires_at)
      SELECT workspace_id,clinic_id,doctor_id,$2,fields,'isolated test offering',now(),now()+interval '1 day' FROM directory_publication_facts WHERE workspace_id=$1`,
      [ws, doctor],
    );
  });
  const app = next({ dev: false });
  await app.prepare();
  const server = createServer(app.getRequestHandler());
  t.after(async () => {
    await new Promise((r) => server.close(r));
    await app.close();
    await closePool();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const read = async (route) => {
    const response = await fetch(origin + route, {
      redirect: "manual",
      headers: { "user-agent": "Twitterbot/1.0", accept: "text/html" },
    });
    return {
      status: response.status,
      html: await response.text(),
      headers: response.headers,
    };
  };
  const indexRoutes = [
    ["/", roster.clinic],
    ["/clinics", roster.clinic],
    ["/specialties", roster.doctor.discipline],
    ["/find-care?speciality=general-practice", roster.clinic],
  ];
  for (const [route, visible] of [
    ...indexRoutes,
    [clinicPath, roster.clinic],
    [profilePath, roster.clinic],
  ]) {
    const before = await read(route);
    assert.equal(before.status, 200, route);
    assert.ok(before.html.includes(visible), route);
    assert.equal(before.headers.get("set-cookie"), null, route);
    const cache = before.headers.get("cache-control");
    assert.match(cache, /no-store|private/, route);
    if (route === profilePath)
      assert.match(
        before.html,
        /<link rel="canonical" href="[^"]+\/clinics\/example-practice\/example-doctor"/,
      );
    assert.ok(!before.html.includes(ws), route);
  }
  // Information remains discoverable while the booking entry is paused by default.
  const paused = await read(profilePath + "/book");
  assert.equal(paused.status, 200);
  assert.match(
    paused.html,
    /<h1[^>]*>Online booking isn(?:’|'|&#x27;|&#8217;|&rsquo;)t open yet<\/h1>/i,
  );
  assert.equal(paused.headers.get("set-cookie"), null);

  process.env.MEDBOOK_PUBLIC_BOOKING = "1";
  const gate = await read(profilePath + "/book");
  const map = await read("/sitemap.xml");
  assert.equal(map.status, 200);
  assert.ok(map.html.includes("/pricing</loc>") && map.html.includes("/for-providers</loc>") && !map.html.includes("/signup"));
  assert.ok(map.html.includes("https://directory.example.test" + profilePath + "</loc>"));
  assert.ok(!map.html.includes("/book") && !map.html.includes("/appointments"));
  assert.ok((await read("/robots.txt")).html.includes("https://directory.example.test/sitemap.xml"));
  for (const [entry, type] of [[clinicPath, "MedicalClinic"], [profilePath, "Person"]]) {
    const {html} = await read(entry);
    const json = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/s);
    assert.ok(json);
    const item = JSON.parse(json[1]);
    assert.equal(item["@type"], type);
    assert.equal(item.url, "https://directory.example.test" + entry);
    assert.ok(!json[1].includes(ws) && !json[1].includes("@example.test"));
  }
  assert.equal(gate.status, 200);
  assert.match(gate.html, /<h1[^>]*>Online booking isn(?:’|'|&#x27;|&#8217;|&rsquo;)t open yet<\/h1>/i);
  assert.doesNotMatch(gate.html, /Continue to appointment times/i);
  assert.equal(gate.headers.get("set-cookie"), null);
  assert.ok(!gate.html.includes(ws), "booking entry does not expose the workspace ID");
  await db().query(
    "UPDATE provider_publications SET withdrawn_at=now() WHERE workspace_id=$1",
    [ws],
  );
  for (const [route, text] of indexRoutes) {
    const after = await read(route);
    assert.equal(after.status, 200, route);
    assert.ok(!after.html.includes(text), route);
  }
  for (const path of [clinicPath, profilePath, profilePath + "/book"]) {
    const unavailable = await read(path);
    assert.equal(unavailable.status, 404, path);
    assert.ok(!unavailable.html.includes(roster.clinic), path);
  }
  assert.ok(!(await read("/sitemap.xml")).html.includes(clinicPath));
});
