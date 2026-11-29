import {
  paynowTestConfig,
  pollPaynow,
  verifyPaynowNotification,
} from "./paynow";
import { recordPaynowNotification } from "./service";

// The result URL is a server-to-server notification. The browser return URL
// only displays the appointment and never supplies a payment outcome.
export async function handlePaynowResult(request: Request) {
  let config;
  try {
    config = paynowTestConfig();
  } catch {
    return new Response("Test integration unavailable", { status: 503 });
  }
  if (!config)
    return new Response("Test integration unavailable", { status: 503 });
  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    .toLowerCase()
    .trim();
  if (contentType !== "application/x-www-form-urlencoded") {
    return new Response("Expected form data", { status: 415 });
  }
  const limit = 16_384;
  if (Number(request.headers.get("content-length")) > limit) {
    return new Response("Payload too large", { status: 413 });
  }
  const reader = request.body?.getReader();
  if (!reader) return new Response("Expected form data", { status: 400 });
  let update;
  try {
    let received = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > limit) {
        await reader.cancel();
        return new Response("Payload too large", { status: 413 });
      }
      chunks.push(value);
    }
    update = verifyPaynowNotification(
      config,
      Buffer.concat(chunks).toString("utf8"),
    );
  } catch {
    return new Response("Invalid payment notification", { status: 400 });
  } finally {
    reader.releaseLock();
  }
  if (update.status !== "pending") {
    try {
      const current = await pollPaynow(config, update.pollUrl);
      if (
        current.reference !== update.reference ||
        current.amountCents !== update.amountCents ||
        current.providerReference !== update.providerReference ||
        current.pollUrl !== update.pollUrl
      ) {
        return new Response("Payment details did not match", { status: 400 });
      }
      if (current.status === "pending")
        return new Response("Status confirmation pending", { status: 503 });
      update = current;
    } catch {
      return new Response("Status confirmation unavailable", { status: 503 });
    }
  }
  const accepted = await recordPaynowNotification(update);
  if (!accepted)
    return new Response("Payment details did not match", { status: 400 });
  return new Response("OK", { status: 200 });
}
