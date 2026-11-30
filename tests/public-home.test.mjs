import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import next from "next";

test("a visitor can open the homepage and must sign in for clinic routes", async (t) => {
  process.env.MEDBOOK_LOCAL_PREVIEW = "0";
  // Guest requests should work without a clinic database connection.
  process.env.DATABASE_URL = "postgres://guest@127.0.0.1:1/unused";
  const app = next({ dev: false });
  await app.prepare();
  const server = createServer(app.getRequestHandler());
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await app.close();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;

  const home = await fetch(origin, { redirect: "manual" });
  assert.equal(home.status, 200);
  assert.equal(home.headers.get("set-cookie"), null);
  const html = await home.text();
  assert.match(html, /id="care-home-title"/);
  assert.match(html, /<img\b[^>]*src="\/clinic-editorial\.webp"/);
  assert.match(html, /href="\/access"[^>]*>Sign in<\/a>/);
  const photo = await fetch(origin + "/clinic-editorial.webp");
  assert.equal(photo.status, 200);
  assert.match(photo.headers.get("content-type"), /^image\/webp/);
  assert.doesNotMatch(html, /href="\/doctors\?speciality=/);
  assert.match(html, /Activate an invitation/);
  for (const asset of ["/brand/mark.svg", "/fonts/inter.woff2", "/fonts/jakarta.woff2", "/manifest.webmanifest", "/opengraph-image.png"]) {
    assert.equal((await fetch(origin + asset)).status, 200, asset);
  }
  const gallery = await fetch(origin + "/preview/foundations", { headers: { accept: "text/html" } });
  assert.equal(gallery.status, 404);
  assert.doesNotMatch(await gallery.text(), /<h1[^>]*>Design foundations/);

  for (const [route, destination] of [
    ["/doctors?q=family", "/doctors?q=family"],
    ["/doctors?speciality=general-practice", "/doctors?speciality=general-practice"],
    ["/doctors/clinic-doctor", "/doctors/clinic-doctor"],
    ["/appointments", "/appointments"],
    ["/doctor/schedule", "/"],
    ["/admin/appointments", "/"],
  ]) {
    const response = await fetch(origin + route, { redirect: "manual" });
    assert.equal(response.status, 307, route);
    const signIn = new URL(response.headers.get("location"), origin);
    assert.equal(signIn.pathname, "/access", route);
    assert.equal(signIn.searchParams.get("next"), destination, route);
  }
});
