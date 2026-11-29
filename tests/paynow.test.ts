import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  initiatePaynow,
  paynowTestConfig,
  paynowTestPhones,
  pollPaynow,
  tracePaynow,
  verifyPaynowNotification,
} from "../lib/payments/paynow";

// Published Paynow hash test vector, not merchant credentials.
const config = {
  integrationId: "1201",
  integrationKey: "3e9fed89-60e1-4ce5-ab6e-6b1eb2d4f977",
  merchantEmail: "merchant@example.test",
  publicBaseUrl: "https://medbook.example.test",
};
const reference = "6c46eed7-e215-46c4-9bd3-d59d514b0a3f";
const pollUrl =
  "https://www.paynow.co.zw/Interface/CheckPayment/?guid=9f24be04-f4a6-4dff-8ab5-455263ba7b6b";
const payment = {
  reference,
  amountCents: 3500,
  phone: paynowTestPhones.success,
  method: "ecocash" as const,
};

function fromPaynow(fields: Record<string, string>) {
  const hash = createHash("sha512")
    .update(Object.values(fields).join("") + config.integrationKey)
    .digest("hex")
    .toUpperCase();
  return new URLSearchParams({ ...fields, hash }).toString();
}

function update(status: string, merchantReference = reference) {
  return fromPaynow({
    reference: merchantReference,
    paynowreference: "482",
    amount: "35.00",
    status,
    pollurl: pollUrl,
  });
}

test("configuration is explicitly test-only and partial settings fail closed", () => {
  assert.equal(paynowTestConfig({}), null);
  assert.throws(() => paynowTestConfig({ PAYNOW_MODE: "test" }));
  assert.throws(() => paynowTestConfig({ PAYNOW_INTEGRATION_KEY: "" }));
  const env = {
    PAYNOW_MODE: "test",
    PAYNOW_INTEGRATION_ID: config.integrationId,
    PAYNOW_INTEGRATION_KEY: config.integrationKey,
    PAYNOW_MERCHANT_EMAIL: config.merchantEmail,
    PAYNOW_PUBLIC_BASE_URL: config.publicBaseUrl,
  };
  assert.deepEqual(paynowTestConfig(env), config);
  assert.throws(() => paynowTestConfig({ ...env, PAYNOW_MODE: "live" }));
  assert.throws(() =>
    paynowTestConfig({ ...env, PAYNOW_PUBLIC_BASE_URL: "http://example.test" }),
  );
});

test("Express Checkout sends a unique signed trace, merchant email and provider test phone for each wallet", async () => {
  // https://developers.paynow.co.zw/docs/paynow/validating_hash/
  const sample =
    "status=Ok&browserurl=https%3a%2f%2fstaging.paynow.co.zw%2fPayment%2fConfirmPayment%2f9510&pollurl=https%3a%2f%2fstaging.paynow.co.zw%2fInterface%2fCheckPayment%2f%3fguid%3dc7ed41da-0159-46da-b428-69549f770413&paynowreference=9510&hash=750DD0B0DF374678707BB5AF915AF81C228B9058AD57BB7120569EC68BBB9C2EFC1B26C6375D2BC562AC909B3CD6B2AF1D42E1A5E479FFAC8F4FB3FDCE71DF4D";
  for (const method of ["ecocash", "onemoney"] as const) {
    const result = await initiatePaynow(
      config,
      { ...payment, method },
      async (url, options) => {
        assert.equal(
          url,
          "https://www.paynow.co.zw/interface/remotetransaction",
        );
        assert.equal(options?.method, "POST");
        const form = new URLSearchParams(String(options?.body));
        const receivedHash = form.get("hash");
        form.delete("hash");
        assert.equal(
          receivedHash,
          createHash("sha512")
            .update([...form.values()].join("") + config.integrationKey)
            .digest("hex")
            .toUpperCase(),
        );
        assert.equal(form.get("merchanttrace"), reference.replaceAll("-", ""));
        assert.equal(form.get("reference"), reference);
        assert.equal(form.get("amount"), "35.00");
        assert.equal(form.get("method"), method);
        assert.equal(form.get("phone"), paynowTestPhones.success);
        assert.equal(form.get("authemail"), config.merchantEmail);
        assert.equal(
          form.get("resulturl"),
          config.publicBaseUrl + "/api/payments/paynow/result",
        );
        return new Response(sample);
      },
    );
    assert.deepEqual(result, {
      kind: "accepted",
      pollUrl:
        "https://staging.paynow.co.zw/Interface/CheckPayment/?guid=c7ed41da-0159-46da-b428-69549f770413",
    });
  }
  let dispatched = false;
  await assert.rejects(
    initiatePaynow(config, { ...payment, phone: "unlisted" }, async () => {
      dispatched = true;
      return new Response();
    }),
  );
  assert.equal(dispatched, false);
});

test("a direct decline is distinct from an ambiguous initiation", async () => {
  assert.deepEqual(
    await initiatePaynow(
      config,
      payment,
      async () => new Response("Status=Error&Error=Insufficient+balance"),
    ),
    { kind: "rejected" },
  );
  await assert.rejects(
    initiatePaynow(config, payment, async () => {
      throw new Error("timeout");
    }),
  );
  await assert.rejects(
    initiatePaynow(
      config,
      payment,
      async () => new Response("status=ok&pollurl=" + pollUrl),
    ),
  );
  await assert.rejects(
    initiatePaynow(
      config,
      payment,
      async () => new Response("status=Error&error=Temporary", { status: 500 }),
    ),
  );
});

test("polls use an empty POST and verify signed status, reference, amount and provider reference", async () => {
  const result = await pollPaynow(config, pollUrl, async (url, options) => {
    assert.equal(url, pollUrl);
    assert.equal(options?.method, "POST");
    assert.equal(options?.body, undefined);
    assert.equal(options?.redirect, "error");
    assert.ok(options?.signal);
    return new Response(update("Awaiting Delivery"));
  });
  assert.deepEqual(result, {
    reference,
    amountCents: 3500,
    providerReference: "482",
    pollUrl,
    status: "paid",
  });
  for (const [provider, status] of [
    ["Created", "pending"],
    ["Sent", "pending"],
    ["Paid", "paid"],
    ["SUCCESS", "paid"],
    ["Cancelled", "failed"],
    ["FAILED", "failed"],
    ["Refunded", "refunded"],
  ])
    assert.equal(
      verifyPaynowNotification(config, update(provider)).status,
      status,
    );
  for (const body of [
    update("Paid").replace("35.00", "25.00"),
    update("Unknown"),
    update("Paid") + "&Amount=35.00",
    "status=Paid",
  ])
    assert.throws(() => verifyPaynowNotification(config, body));
  await assert.rejects(
    pollPaynow(config, "https://medbook.example.test/redirect", async () =>
      assert.fail("Unexpected outbound call"),
    ),
  );
});

test("a lost initiation can be traced, and an inconclusive trace never becomes a successful payment", async () => {
  const result = await tracePaynow(config, reference, async (url, options) => {
    assert.equal(url, "https://www.paynow.co.zw/interface/trace");
    const form = new URLSearchParams(String(options?.body));
    assert.equal(form.get("merchanttrace"), reference.replaceAll("-", ""));
    return new Response(update("Paid"));
  });
  assert.equal(result?.status, "paid");
  assert.equal(
    await tracePaynow(
      config,
      reference,
      async () => new Response(fromPaynow({ status: "NotFound" })),
    ),
    null,
  );
  await assert.rejects(
    tracePaynow(config, reference, async () => new Response("status=NotFound")),
  );
  await assert.rejects(
    tracePaynow(
      config,
      reference,
      async () => new Response(update("Paid", "another")),
    ),
  );
});
