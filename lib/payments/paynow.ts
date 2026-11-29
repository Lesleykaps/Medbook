import { createHash, timingSafeEqual } from "node:crypto";
import { walletMethods, type WalletMethod } from "../booking/types";

// Paynow Express Checkout test subscribers. Real subscriber numbers are never sent.
export const paynowTestPhones = {
  success: "0771111111",
  delayed: "0772222222",
  cancelled: "0773333333",
  insufficient: "0774444444",
} as const;

export type PaynowConfig = {
  integrationId: string;
  integrationKey: string;
  merchantEmail: string;
  publicBaseUrl: string;
};

export type PaynowUpdate = {
  reference: string;
  amountCents: number;
  providerReference: string;
  pollUrl: string;
  status: "pending" | "paid" | "failed" | "refunded";
};

type InitiateRequest = {
  reference: string;
  amountCents: number;
  method: WalletMethod;
  phone: string;
};

export function paynowTestConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): PaynowConfig | null {
  const {
    PAYNOW_MODE: mode,
    PAYNOW_INTEGRATION_ID: integrationId,
    PAYNOW_INTEGRATION_KEY: integrationKey,
    PAYNOW_MERCHANT_EMAIL: merchantEmail,
    PAYNOW_PUBLIC_BASE_URL: publicBaseUrl,
  } = env;
  if (
    [
      mode, integrationId, integrationKey, merchantEmail, publicBaseUrl,
      env.PAYNOW_USD_WALLETS,
    ].every((value) => value === undefined)
  )
    return null;
  const base = publicBaseUrl ? URL.parse(publicBaseUrl) : null;
  if (
    mode !== "test" ||
    !integrationId ||
    !/^[1-9]\d*$/.test(integrationId) ||
    !integrationKey?.trim() ||
    integrationKey !== integrationKey.trim() ||
    !merchantEmail ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(merchantEmail) ||
    !base ||
    base.protocol !== "https:" ||
    base.pathname !== "/" ||
    base.search ||
    base.hash ||
    base.username ||
    base.password
  )
    throw new Error("The Paynow test integration is not configured correctly.");
  return {
    integrationId,
    integrationKey,
    merchantEmail,
    publicBaseUrl: base.origin,
  };
}

// The shopping cart sets the currency. Checkout availability is independent
// of the credentials needed to reconcile payments already sent to Paynow.
export function paynowUsdWallets(): readonly WalletMethod[] {
  const configured = process.env.PAYNOW_USD_WALLETS;
  if (configured === undefined) return walletMethods;
  const enabled = configured
    .toLowerCase()
    .split(",")
    .map((value) => value.trim());
  return walletMethods.filter((method) => enabled.includes(method));
}

function digest(fields: URLSearchParams, key: string) {
  const hash = createHash("sha512");
  // Hash the decoded values in wire order, excluding the hash itself.
  for (const [name, value] of fields) {
    if (name.toLowerCase() !== "hash") hash.update(value, "utf8");
  }
  return hash.update(key, "utf8").digest();
}

function signed(fields: Record<string, string>, config: PaynowConfig) {
  const form = new URLSearchParams(fields);
  form.set(
    "hash",
    digest(form, config.integrationKey).toString("hex").toUpperCase(),
  );
  return form;
}

function parseFields(raw: string) {
  if (!raw || raw.length > 32768)
    throw new Error("Invalid Paynow response size.");
  const fields = new URLSearchParams();
  for (const [name, value] of new URLSearchParams(raw)) {
    const key = name.toLowerCase();
    if (!key || fields.has(key))
      throw new Error("Invalid Paynow response fields.");
    fields.append(key, value);
  }
  return fields;
}

function verifySignature(fields: URLSearchParams, config: PaynowConfig) {
  const supplied = fields.get("hash");
  if (
    !supplied ||
    !/^[\da-f]{128}$/i.test(supplied) ||
    !timingSafeEqual(
      Buffer.from(supplied, "hex"),
      digest(fields, config.integrationKey),
    )
  )
    throw new Error("Invalid Paynow signature.");
}

const pollHosts = new Set([
  "www.paynow.co.zw",
  "paynow.co.zw",
  "staging.paynow.co.zw",
]);
const guidPattern = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
function validatedPollUrl(value: string | null) {
  const url = value ? URL.parse(value) : null;
  if (
    !url ||
    url.protocol !== "https:" ||
    !pollHosts.has(url.hostname) ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    !/^\/interface\/checkpayment\/?$/i.test(url.pathname) ||
    url.searchParams.size !== 1 ||
    !guidPattern.test(url.searchParams.get("guid") ?? "")
  )
    throw new Error("Invalid Paynow polling URL.");
  return url.href;
}

function merchantTrace(reference: string) {
  if (guidPattern.test(reference)) return reference.replaceAll("-", "");
  if (/^[a-z\d]{1,32}$/i.test(reference)) return reference;
  throw new Error("Invalid Paynow payment reference.");
}

async function post(
  url: string,
  body: URLSearchParams | undefined,
  fetcher: typeof fetch,
) {
  const response = await fetcher(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Paynow is temporarily unavailable.");
  return parseFields(await response.text());
}

export async function initiatePaynow(
  config: PaynowConfig,
  request: InitiateRequest,
  fetcher: typeof fetch = fetch,
): Promise<{ kind: "accepted"; pollUrl: string } | { kind: "rejected" }> {
  const { amountCents, method, phone, reference } = request;
  if (
    !Number.isSafeInteger(amountCents) ||
    amountCents <= 0 ||
    (method !== "ecocash" && method !== "onemoney") ||
    !Object.values<string>(paynowTestPhones).includes(phone)
  )
    throw new Error("Invalid Paynow test payment.");
  const form = signed(
    {
      id: config.integrationId,
      reference,
      amount: (amountCents / 100).toFixed(2),
      returnurl: config.publicBaseUrl + "/appointments",
      resulturl: config.publicBaseUrl + "/api/payments/paynow/result",
      authemail: config.merchantEmail,
      method,
      phone,
      merchanttrace: merchantTrace(reference),
      status: "Message",
    },
    config,
  );
  const reply = await post(
    "https://www.paynow.co.zw/interface/remotetransaction",
    form,
    fetcher,
  );
  const status = reply.get("status")?.toLowerCase();
  // Paynow documents an unsigned status=Error&error=... only on direct initiation.
  if (status === "error" && reply.get("error")) {
    if (reply.has("hash")) verifySignature(reply, config);
    if (
      process.env.MEDBOOK_LOCAL_PREVIEW === "1" &&
      process.env.MEDBOOK_PAYNOW_DIAGNOSTICS === "1"
    ) {
      let message = reply.get("error")!;
      for (const privateValue of [
        config.integrationKey,
        config.integrationId,
        config.merchantEmail,
        phone,
        reference,
      ])
        message = message.replaceAll(privateValue, "[redacted]");
      message = message
        .replace(/https?:\/\/\S+|\S+@\S+|[\da-f-]{12,}|\d{5,}/gi, "[redacted]")
        .replace(/\s+/g, " ");
      console.info(
        "Paynow test decline (" + method + "): " + message.slice(0, 220),
      );
    }
    return { kind: "rejected" };
  }
  verifySignature(reply, config);
  if (status !== "ok") throw new Error("Unexpected Paynow initiation status.");
  return { kind: "accepted", pollUrl: validatedPollUrl(reply.get("pollurl")) };
}

function paymentStatus(value: string | null): PaynowUpdate["status"] {
  switch (value?.trim().toLowerCase()) {
    case "created":
    case "sent":
    case "pending":
      return "pending";
    case "paid":
    case "success":
    case "awaiting delivery":
    case "delivered":
      return "paid";
    case "cancelled":
    case "failed":
      return "failed";
    case "refunded":
      return "refunded";
    default:
      throw new Error("Unrecognized Paynow payment status.");
  }
}

function verifiedUpdate(
  fields: URLSearchParams,
  config: PaynowConfig,
): PaynowUpdate {
  verifySignature(fields, config);
  const reference = fields.get("reference"),
    providerReference = fields.get("paynowreference");
  const amount = /^(\d+)(?:\.(\d{1,2}))?$/.exec(fields.get("amount") ?? "");
  if (!reference || !providerReference || !amount)
    throw new Error("Incomplete Paynow payment details.");
  const amountCents = Number(amount[1] + (amount[2] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0)
    throw new Error("Invalid Paynow amount.");
  return {
    reference,
    providerReference,
    amountCents,
    status: paymentStatus(fields.get("status")),
    pollUrl: validatedPollUrl(fields.get("pollurl")),
  };
}

export function verifyPaynowNotification(
  config: PaynowConfig,
  rawBody: string,
): PaynowUpdate {
  return verifiedUpdate(parseFields(rawBody), config);
}

export async function pollPaynow(
  config: PaynowConfig,
  url: string,
  fetcher: typeof fetch = fetch,
) {
  const reply = await post(validatedPollUrl(url), undefined, fetcher);
  return verifiedUpdate(reply, config);
}

export async function tracePaynow(
  config: PaynowConfig,
  reference: string,
  fetcher: typeof fetch = fetch,
) {
  const form = signed(
    {
      id: config.integrationId,
      merchanttrace: merchantTrace(reference),
      status: "Message",
    },
    config,
  );
  const reply = await post(
    "https://www.paynow.co.zw/interface/trace",
    form,
    fetcher,
  );
  if (reply.get("status")?.toLowerCase() === "notfound") {
    verifySignature(reply, config);
    return null;
  }
  const result = verifiedUpdate(reply, config);
  if (result.reference !== reference)
    throw new Error("Paynow trace reference mismatch.");
  return result;
}
