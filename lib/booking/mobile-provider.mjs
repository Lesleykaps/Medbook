// Sender provisioning and template approvals belong to the practice. An unset limit turns the adapter off.
export function mobileConfig(env) {
  const cap = Number(env.MEDBOOK_MOBILE_MONTHLY_LIMIT);
  if (
    env.MEDBOOK_MOBILE_DELIVERY !== "twilio" ||
    !/^AC[0-9a-f]{32}$/i.test(env.TWILIO_ACCOUNT_SID ?? "") ||
    !/^[0-9a-f]{32}$/i.test(env.TWILIO_AUTH_TOKEN ?? "") ||
    !/^MG[0-9a-f]{32}$/i.test(env.TWILIO_MESSAGING_SERVICE_SID ?? "") ||
    !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(
      env.MEDBOOK_MOBILE_WORKSPACE ?? "",
    ) ||
    !Number.isInteger(cap) ||
    cap < 1 ||
    cap > 10000
  )
    return null;
  const templates = Object.entries({
    sms: env.MEDBOOK_SMS_TEMPLATE_SID,
    whatsapp: env.MEDBOOK_WHATSAPP_TEMPLATE_SID,
  }).filter(([, sid]) => /^HX[0-9a-f]{32}$/i.test(sid ?? ""));
  return templates.length
    ? {
        workspace: env.MEDBOOK_MOBILE_WORKSPACE,
        cap,
        templates: Object.fromEntries(templates),
        account: env.TWILIO_ACCOUNT_SID,
        token: env.TWILIO_AUTH_TOKEN,
        service: env.TWILIO_MESSAGING_SERVICE_SID,
      }
    : null;
}
export async function mobileProvider(
  config,
  channel,
  to,
  providerId,
  fetcher = fetch,
) {
  const url =
    "https://api.twilio.com/2010-04-01/Accounts/" +
    config.account +
    "/Messages";
  const headers = {
    Authorization:
      "Basic " +
      Buffer.from(config.account + ":" + config.token).toString("base64"),
  };
  const body = providerId
    ? undefined
    : new URLSearchParams({
        To: channel === "whatsapp" ? "whatsapp:" + to : to,
        MessagingServiceSid: config.service,
        ContentSid: config.templates[channel],
      });
  const response = await fetcher(
    providerId ? url + "/" + providerId + ".json" : url + ".json",
    {
      method: providerId ? "GET" : "POST",
      body,
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(6500),
    },
  );
  if (!response.ok)
    return {
      state: providerId
        ? "accepted"
        : response.status >= 500
          ? "uncertain"
          : "failed",
      id: providerId,
    };
  const message = await response.json();
  if (
    !/^(SM|MM)[a-f\d]{32}$/i.test(message.sid ?? "") ||
    (providerId && message.sid !== providerId)
  )
    return { state: providerId ? "accepted" : "uncertain", id: providerId };
  const state = ["delivered", "read"].includes(message.status)
    ? "delivered"
    : ["failed", "undelivered", "canceled"].includes(message.status)
      ? "failed"
      : "accepted";
  return { state, id: message.sid };
}
