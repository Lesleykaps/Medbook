import { createServer } from "node:http";

// The public tunnel points at this loopback listener. Only the signed webhook
// handler is forwarded to Next.js. The browser return page contains no records.
const resultPath = "/api/payments/paynow/result";
const port = (value, fallback) => {
  const number = Number(value ?? fallback);
  if (!Number.isInteger(number) || number < 1 || number > 65535)
    throw new Error("Expected a port between 1 and 65535.");
  return number;
};
const appPort = port(process.argv[2], 3100);
const relayPort = port(process.argv[3], 3101);
if (appPort === relayPort) throw new Error("Use separate app and relay ports.");
const appOrigin = "http://127.0.0.1:" + appPort;
const returnPage = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Return to MedBook</title><main><h1>Return to MedBook</h1>
<p>Open My appointments on the computer running the MedBook test to see your payment status.</p>
<p><a href="${appOrigin}/appointments">Open My appointments</a></p></main></html>`;

const relay = createServer(
  { requestTimeout: 15000, headersTimeout: 10000 },
  async (request, response) => {
    const reply = (status, message, type = "text/plain; charset=utf-8") => {
      response.writeHead(status, {
        "Content-Type": type,
        "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      });
      response.end(message);
    };

    if (
      (request.method === "GET" || request.method === "HEAD") &&
      request.url === "/appointments"
    )
      return reply(200, returnPage, "text/html; charset=utf-8");
    if (request.url !== resultPath) return reply(404, "Not found");
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      return reply(405, "Expected POST");
    }
    const mediaType = request.headers["content-type"]
      ?.split(";")[0]
      .trim()
      .toLowerCase();
    if (mediaType !== "application/x-www-form-urlencoded")
      return reply(415, "Expected form data");
    const limit = 16_384;
    if (Number(request.headers["content-length"]) > limit)
      return reply(413, "Payload too large");
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > limit) return reply(413, "Payload too large");
        chunks.push(chunk);
      }
      const result = await fetch(appOrigin + resultPath, {
        method: "POST",
        headers: { "Content-Type": mediaType },
        body: Buffer.concat(chunks),
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      await result.body?.cancel();
      // Keep a receipt for verification without recording the signed payload,
      // wallet details, cookies or merchant credentials.
      console.info(
        new Date().toISOString(),
        "Paynow callback HTTP",
        result.status,
      );
      reply(result.status, result.ok ? "OK" : "Callback not accepted");
    } catch {
      if (!response.destroyed) reply(502, "MedBook callback unavailable");
    }
  },
);
relay.listen(relayPort, "127.0.0.1", () => {
  console.info(
    "Paynow callback listener on http://127.0.0.1:" + relayPort + resultPath,
  );
});
