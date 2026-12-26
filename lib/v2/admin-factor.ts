import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function key() {
  const value = process.env.MEDBOOK_V2_ADMIN_FACTOR_KEY;
  if (!value || !/^[a-f0-9]{64}$/i.test(value)) throw new Error("V2 administrator factor key is not configured");
  return Buffer.from(value, "hex");
}
export function newFactorSecret() {
  const bytes = randomBytes(20);
  let bits = 0, buffer = 0, result = "";
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) { bits -= 5; result += alphabet[(buffer >>> bits) & 31]; }
  }
  return result;
}
function decode(secret: string) {
  if (!/^[A-Z2-7]{32}$/.test(secret)) throw new Error("Invalid administrator factor");
  const bytes: number[] = [];
  let bits = 0, buffer = 0;
  for (const char of secret) {
    buffer = (buffer << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) { bits -= 8; bytes.push((buffer >>> bits) & 255); }
  }
  return Buffer.from(bytes);
}
export function sealFactor(secret: string, userId: string) {
  decode(secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(userId));
  const body = Buffer.concat([cipher.update(secret, "ascii"), cipher.final()]);
  return [iv, body, cipher.getAuthTag()].map(part => part.toString("base64url")).join(".");
}
export function openFactor(encrypted: string, userId: string) {
  const parts = encrypted.split(".");
  if (parts.length !== 3) throw new Error("Invalid administrator factor");
  const [iv, body, tag] = parts.map(part => Buffer.from(part, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAAD(Buffer.from(userId));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("ascii");
}
function codeAt(secret: string, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  return ((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0");
}
export function currentCode(secret: string, at = Date.now()) { return codeAt(secret, Math.floor(at / 30_000)); }
export function verifyCode(secret: string, code: string, previous: number, at = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  const step = Math.floor(at / 30_000);
  for (const candidate of [step - 1, step, step + 1]) {
    if (candidate > previous && timingSafeEqual(Buffer.from(codeAt(secret, candidate)), Buffer.from(code))) return candidate;
  }
  return null;
}
