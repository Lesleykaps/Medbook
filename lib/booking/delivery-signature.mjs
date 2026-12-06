import { createHmac, timingSafeEqual } from "node:crypto";

export function receiptKey(env) {
  const secret = env.MEDBOOK_RESEND_WEBHOOK_SECRET;
  if (!secret || !/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(secret)) return null;
  const key = Buffer.from(secret.slice(6), "base64");
  return key.length >= 24 ? key : null;
}

export function receiptTag(key, id) {
  const proof = createHmac("sha256", key).update("medbook-notice:" + id).digest("hex");
  return id + "_" + proof;
}

export function validReceiptSignature(key, headers, bytes, now = Date.now()) {
  const id = headers.get("svix-id");
  const stamp = headers.get("svix-timestamp");
  const sig = headers.get("svix-signature");
  if (!id || !/^msg_[A-Za-z0-9_-]{1,128}$/.test(id) || !stamp ||
      !/^\d{1,12}$/.test(stamp) || Math.abs(now / 1000 - Number(stamp)) > 300 ||
      !sig || sig.length > 1024) return false;
  const expected = createHmac("sha256", key).update(id + "." + stamp + ".").update(bytes).digest();
  return sig.split(/\s+/).some((item) => {
    if (!/^v1,[A-Za-z0-9+/]{43}=$/.test(item)) return false;
    return timingSafeEqual(expected, Buffer.from(item.slice(3), "base64"));
  });
}
