import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function platformEnabled() {
  return (
    process.env.MEDBOOK_PLATFORM_ENABLED === "1" &&
    /^[0-9a-f]{64}$/i.test(process.env.MEDBOOK_PLATFORM_KEY ?? "")
  );
}

function encryptionKey(domain: "platform" | "clinic") {
  const key = domain === "clinic" ? process.env.MEDBOOK_STAFF_MFA_KEY : process.env.MEDBOOK_PLATFORM_KEY;
  if (!key || !/^[a-f0-9]{64}$/i.test(key) || (domain === "platform" && !platformEnabled())) throw new Error("Operator sign-in is unavailable.");
  return Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(key, "hex"),
      "",
      domain + "/totp/v1",
      32,
    ),
  );
}

export function generateTotpSecret() {
  const bytes = randomBytes(20);
  let bits = 0;
  let buffer = 0;
  let encoded = "";
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      encoded += alphabet[(buffer >>> bits) & 31];
    }
  }
  return encoded;
}
function secretBytes(secret: string) {
  if (!/^[A-Z2-7]{32}$/.test(secret))
    throw new Error("Invalid authenticator enrollment.");
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of secret) {
    buffer = (buffer << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >>> bits) & 255);
    }
  }
  return Buffer.from(bytes);
}

export function sealFactor(secret: string, operatorId: string, domain: "platform" | "clinic" = "platform") {
  secretBytes(secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(domain), iv);
  cipher.setAAD(Buffer.from(operatorId));
  const ciphertext = Buffer.concat([
    cipher.update(secret, "ascii"),
    cipher.final(),
  ]);
  return [iv, ciphertext, cipher.getAuthTag()]
    .map((part) => part.toString("base64url"))
    .join(".");
}
export function openFactor(value: string, operatorId: string, domain: "platform" | "clinic" = "platform") {
  const [iv, ciphertext, tag] = value
    .split(".")
    .map((part) => Buffer.from(part, "base64url"));
  const cipher = createDecipheriv("aes-256-gcm", encryptionKey(domain), iv);
  cipher.setAAD(Buffer.from(operatorId));
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(ciphertext), cipher.final()]).toString(
    "ascii",
  );
}

// RFC 6238 with the interoperable six-digit, 30-second SHA-1 profile.
function atStep(secret: string, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", secretBytes(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  return ((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000)
    .toString()
    .padStart(6, "0");
}
export function currentTotp(secret: string, instant = Date.now()) {
  return atStep(secret, Math.floor(instant / 30_000));
}
export function matchingStep(
  secret: string,
  value: string,
  previous: number,
  instant: Date,
) {
  if (!/^\d{6}$/.test(value)) return null;
  const step = Math.floor(instant.getTime() / 30_000);
  let match: number | null = null;
  for (const candidate of [step - 1, step, step + 1]) {
    const same = timingSafeEqual(
      Buffer.from(atStep(secret, candidate)),
      Buffer.from(value),
    );
    if (same && candidate > previous) match = candidate;
  }
  return match;
}
export function newRecoveryCodes() {
  return Array.from({ length: 8 }, () =>
    randomBytes(16).toString("hex").toUpperCase().match(/.{4}/g)!.join("-"),
  );
}
export function normalizeRecoveryCode(value: string) {
  const code = value.trim().toUpperCase().replaceAll("-", "");
  return /^[0-9A-F]{32}$/.test(code) ? code : null;
}
