import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { after, test, type TestContext } from "node:test";
import { db } from "../lib/booking/database";
import {
  actorFor,
  book,
  changePreviewRole,
  closePool,
  directoryFor,
  newPreview,
  reviewPayment,
  slotsFor,
  visitsFor,
} from "../lib/booking/store";
import type { PaymentStatus } from "../lib/booking/types";
import { handlePaynowResult } from "../lib/payments/notification";
import {
  paynowTestConfig,
  verifyPaynowNotification,
} from "../lib/payments/paynow";
import {
  bookWithPayment,
  recordPaynowNotification,
  refreshWalletPayment,
  retryWalletPayment,
  walletAvailabilityFor,
} from "../lib/payments/service";

after(closePool);

function testGateway(t: TestContext) {
  const env = {
    PAYNOW_MODE: "test",
    PAYNOW_USD_WALLETS: "ecocash,onemoney",
    PAYNOW_INTEGRATION_ID: "99",
    PAYNOW_INTEGRATION_KEY: "fixture-key",
    PAYNOW_MERCHANT_EMAIL: "merchant@example.test",
    PAYNOW_PUBLIC_BASE_URL: "https://medbook.example.test",
  };
  for (const [name, value] of Object.entries(env)) {
    const original = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (original === undefined) delete process.env[name];
      else process.env[name] = original;
    });
  }
  const config = paynowTestConfig()!;
  function signed(fields: Record<string, string>) {
    const hash = createHash("sha512")
      .update(Object.values(fields).join("") + config.integrationKey)
      .digest("hex");
    return new URLSearchParams({ ...fields, hash }).toString();
  }
  return { config, signed };
}

test("a configured OneMoney attempt reconciles signed, matching notifications into the same booking in all three workspaces", async (t) => {
  const { config, signed } = testGateway(t);
  const pollUrl =
    "https://www.paynow.co.zw/Interface/CheckPayment/?guid=" + randomUUID();
  const providerReference = randomUUID().replaceAll("-", "");
  let attempt = "";
  let polledBody: string | undefined;
  const transport = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      if (url === pollUrl) {
        assert.equal(options.method, "POST");
        if (!polledBody) throw new Error("Provider offline");
        return new Response(polledBody);
      }
      assert.equal(url, "https://www.paynow.co.zw/interface/remotetransaction");
      const sent = new URLSearchParams(String(options.body));
      assert.equal(sent.get("method"), "onemoney");
      assert.equal(sent.get("phone"), "0772222222");
      attempt = sent.get("reference")!;
      return new Response(signed({ status: "Ok", pollurl: pollUrl }));
    },
  );
  const token = await newPreview();
  const patient = (await actorFor(token))!;
  const [clinician] = await directoryFor(patient, "dr-farai-mutasa");
  const slot = (
    await slotsFor(patient, clinician.doctor_id, clinician.visit_type_id)
  ).find((s) => s.state === "open")!;
  const reference = await bookWithPayment(patient, slot.id, clinician.slug, {
    method: "onemoney",
    scenario: "delayed",
  });
  assert.equal(transport.mock.callCount(), 1);
  assert.ok(attempt);
  assert.notEqual(attempt, reference);
  await changePreviewRole(token, "doctor", reference);
  const doctor = (await actorFor(token))!;
  await changePreviewRole(token, "admin", reference);
  const admin = (await actorFor(token))!;
  async function checkShared(status: PaymentStatus) {
    const views = await Promise.all(
      [patient, doctor, admin].map(async (actor) =>
        (await visitsFor(actor)).find((v) => v.reference === reference),
      ),
    );
    const record = views[0];
    assert.ok(record);
    assert.equal(record.payment, status);
    assert.equal(
      record.status,
      status === "pending" ? "awaiting_payment" : "confirmed",
    );
    assert.equal(record.payment_method, "onemoney");
    assert.equal(record.payment_mode, "paynow-test");
    assert.equal(record.payment_attempt, attempt);
    assert.equal(record.amount_cents, clinician.fee_cents);
    assert.deepEqual(views[1], record);
    assert.deepEqual(views[2], record);
  }
  const amount = (clinician.fee_cents / 100).toFixed(2);
  function message(status: string, fields: Record<string, string> = {}) {
    return signed({
      reference: attempt,
      paynowreference: providerReference,
      pollurl: pollUrl,
      status,
      amount,
      ...fields,
    });
  }
  function notify(status: string, fields: Record<string, string> = {}) {
    return recordPaynowNotification(
      verifyPaynowNotification(config, message(status, fields)),
    );
  }
  function callback(body: string) {
    return handlePaynowResult(
      new Request(config.publicBaseUrl + "/api/payments/paynow/result", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body,
      }),
    );
  }
  await checkShared("pending");
  // The cart can stop offering OneMoney while this accepted payment is in flight.
  process.env.PAYNOW_USD_WALLETS = "ecocash";
  assert.equal(await notify("Paid", { amount: "0.01" }), false);
  assert.equal(await notify("Paid", { reference: randomUUID() }), false);
  assert.equal(
    await notify("Paid", {
      pollurl: pollUrl.replace(/guid=.*/, "guid=" + randomUUID()),
    }),
    false,
  );
  await checkShared("pending");
  assert.equal(
    (await callback(message("Paid").replace("status=Paid", "status=Failed")))
      .status,
    400,
  );
  assert.equal((await callback(message("Paid"))).status, 503);
  await checkShared("pending");
  polledBody = message("Paid");
  assert.equal((await callback(message("Paid"))).status, 200);
  await checkShared("paid");
  assert.equal(await notify("Paid"), true);
  assert.equal(await notify("Sent"), true);
  assert.equal(
    await notify("Failed", { paynowreference: "different-provider-id" }),
    false,
  );
  await checkShared("paid");
  assert.equal(await notify("Refunded"), true);
  assert.equal(await notify("Paid"), true);
  await checkShared("refunded");
});

test("a verified late payment goes to admin review while another patient keeps the released slot", async (t) => {
  const { config, signed } = testGateway(t);
  const pollUrl =
    "https://www.paynow.co.zw/Interface/CheckPayment/?guid=" + randomUUID();
  let paidBody = "";
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string) =>
      new Response(
        url === pollUrl ? paidBody : signed({ status: "Ok", pollurl: pollUrl }),
      ),
  );
  const token = await newPreview();
  const patient = (await actorFor(token))!;
  const [doctor] = await directoryFor(patient, "dr-tendai-moyo");
  const slot = (await slotsFor(patient, doctor.doctor_id)).find(
    (s) => s.state === "open",
  )!;
  const ref = await bookWithPayment(patient, slot.id, doctor.slug, {
    method: "ecocash",
  });
  const pending = (await visitsFor(patient)).find((v) => v.reference === ref)!;
  await assert.rejects(book(patient, slot.id, doctor.slug));
  await db().query(
    "UPDATE appointments SET hold_until=now()-interval '1 second' WHERE workspace_id=$1 AND reference=$2",
    [patient.workspace, ref],
  );
  await db().query(
    "INSERT INTO accounts VALUES ($1,'second','patient','Test patient')",
    [patient.workspace],
  );
  const second = { ...patient, account: "second" };
  paidBody = signed({
    reference: pending.payment_attempt!,
    status: "Paid",
    amount: "35.00",
    paynowreference: randomUUID(),
    pollurl: pollUrl,
  });
  const callback = () =>
    handlePaynowResult(
      new Request(config.publicBaseUrl + "/api/payments/paynow/result", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: paidBody,
      }),
    );
  const [replacement, receipt] = await Promise.all([
    book(second, slot.id, doctor.slug),
    callback(),
  ]);
  assert.equal(receipt.status, 200);
  assert.equal((await callback()).status, 200);
  const expired = (await visitsFor(patient)).find((v) => v.reference === ref)!;
  assert.equal(expired.status, "expired");
  assert.equal(expired.payment, "paid");
  assert.deepEqual(expired.notices, []);
  assert.equal(expired.reviews.length, 1);
  assert.equal(expired.reviews[0].provider_reference, null);
  assert.equal(
    (await visitsFor(second)).find((v) => v.reference === replacement)?.status,
    "confirmed",
  );
  await assert.rejects(
    retryWalletPayment(patient, ref, "success", pending.payment_attempt!),
  );
  await assert.rejects(reviewPayment(patient, ref, pending.payment_attempt!));
  await changePreviewRole(token, "admin", ref);
  const admin = (await actorFor(token))!;
  const review = (await visitsFor(admin)).find((v) => v.reference === ref)!
    .reviews[0];
  assert.equal(review.reason, "late_payment");
  assert.ok(review.provider_reference);
  await reviewPayment(admin, ref, review.id);
  assert.ok(
    (await visitsFor(admin)).find((v) => v.reference === ref)!.reviews[0]
      .reviewed_at,
  );
});

test("an EcoCash-only USD cart prevents OneMoney bookings and retries before contacting Paynow", async (t) => {
  testGateway(t);
  const transport = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("status=Error&error=Declined"),
  );
  const patient = (await actorFor(await newPreview()))!;
  const [doctor] = await directoryFor(patient, "dr-tendai-moyo");
  const [first, second, queued] = (
    await slotsFor(patient, doctor.doctor_id, doctor.visit_type_id)
  ).filter((slot) => slot.state === "open");
  const reference = await bookWithPayment(patient, first.id, doctor.slug, {
    method: "onemoney",
  });
  const failed = (await visitsFor(patient)).find(
    (visit) => visit.reference === reference,
  )!;
  assert.equal(failed.payment, "failed");
  // The booking transaction can finish just before a restart changes the cart.
  const notYetSent = await book(patient, queued.id, doctor.slug, {
    id: randomUUID(),
    method: "onemoney",
    mode: "paynow-test",
    scenario: "success",
  });
  process.env.PAYNOW_USD_WALLETS = "ecocash";
  assert.deepEqual(walletAvailabilityFor(patient), {
    mode: "paynow-test",
    methods: ["ecocash"],
  });
  await assert.rejects(
    bookWithPayment(patient, second.id, doctor.slug, { method: "onemoney" }),
    /unavailable for USD/,
  );
  await assert.rejects(
    retryWalletPayment(patient, reference, "success", failed.payment_attempt!),
    /unavailable/,
  );
  assert.deepEqual(
    (await visitsFor(patient)).find((visit) => visit.reference === reference),
    failed,
  );
  assert.equal(await refreshWalletPayment(patient, notYetSent), "failed");
  assert.equal(transport.mock.callCount(), 1);
  await bookWithPayment(patient, second.id, doctor.slug, { method: "ecocash" });
  assert.equal(transport.mock.callCount(), 2);
});

test("a lost initiation stays pending after an inconclusive trace and can settle from a later signed callback", async (t) => {
  const { config, signed } = testGateway(t);
  const calls: string[] = [];
  let traceResponse = "status=Error&error=Unavailable";
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    if (url.endsWith("/remotetransaction"))
      throw new Error("Interrupted after dispatch");
    assert.equal(url, "https://www.paynow.co.zw/interface/trace");
    return new Response(traceResponse);
  });
  const patient = (await actorFor(await newPreview()))!;
  const [doctor] = await directoryFor(patient, "dr-tendai-moyo");
  const slot = (
    await slotsFor(patient, doctor.doctor_id, doctor.visit_type_id)
  ).find((s) => s.state === "open")!;
  const reference = await bookWithPayment(patient, slot.id, doctor.slug, {
    method: "ecocash",
  });
  const attempt = (await visitsFor(patient)).find(
    (v) => v.reference === reference,
  )!.payment_attempt!;
  await db().query(
    "UPDATE payment_attempts SET dispatched_at=now()-interval '2 minutes', last_checked_at=NULL WHERE id=$1",
    [attempt],
  );
  await assert.rejects(refreshWalletPayment(patient, reference));
  assert.equal(
    (await visitsFor(patient)).find((v) => v.reference === reference)!.payment,
    "pending",
  );
  await db().query(
    "UPDATE payment_attempts SET last_checked_at=NULL WHERE id=$1",
    [attempt],
  );
  traceResponse = signed({ status: "NotFound" });
  await assert.rejects(
    refreshWalletPayment(patient, reference),
    /check again/i,
  );
  const pending = (await visitsFor(patient)).find(
    (v) => v.reference === reference,
  )!;
  assert.equal(pending.payment, "pending");
  assert.equal(pending.payment_attempt, attempt);
  await assert.rejects(
    retryWalletPayment(patient, reference, "success", attempt),
  );
  const paid = verifyPaynowNotification(
    config,
    signed({
      reference: attempt,
      paynowreference: randomUUID(),
      pollurl:
        "https://www.paynow.co.zw/Interface/CheckPayment/?guid=" + randomUUID(),
      status: "Paid",
      amount: (doctor.fee_cents / 100).toFixed(2),
    }),
  );
  assert.equal(await recordPaynowNotification(paid), true);
  assert.equal(await refreshWalletPayment(patient, reference), "paid");
  assert.equal(
    calls.filter((url) => url.endsWith("/remotetransaction")).length,
    1,
  );
});
