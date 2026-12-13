import { GetObjectCommand, PutObjectCommand, DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

const keyPattern = /^(?:payment-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.enc$/i;
const maxEncryptedSize = 5_000_028;

function config() {
  const bucket = process.env.MEDBOOK_V2_STORAGE_BUCKET;
  if (process.env.NODE_ENV === "production" || process.env.MEDBOOK_V2_STORAGE_BACKEND === "s3") {
    const endpoint = process.env.MEDBOOK_V2_STORAGE_ENDPOINT;
    const region = process.env.MEDBOOK_V2_STORAGE_REGION;
    const accessKeyId = process.env.MEDBOOK_V2_STORAGE_ACCESS_KEY_ID;
    const secretAccessKey = process.env.MEDBOOK_V2_STORAGE_SECRET_ACCESS_KEY;
    if (!bucket || !endpoint || !region || !accessKeyId || !secretAccessKey)
      throw new Error("Private V2 object storage is not configured");
    const url = new URL(endpoint);
    if (url.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && url.protocol === "http:" &&
      ["127.0.0.1", "localhost"].includes(url.hostname))) throw new Error("Private V2 object storage endpoint must use HTTPS");
    return { kind: "s3" as const, bucket, client: new S3Client({ region, endpoint: url.origin, forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey } }) };
  }
  const directory = process.env.MEDBOOK_V2_EVIDENCE_DIR;
  if (!directory || !path.isAbsolute(directory)) throw new Error("Private local V2 evidence storage is not configured");
  return { kind: "local" as const, directory };
}

function checkedKey(key: string) {
  if (!keyPattern.test(key)) throw new Error("Invalid private evidence key");
  return key;
}

export async function putPrivateBlob(key: string, bytes: Buffer) {
  checkedKey(key);
  if (bytes.length > maxEncryptedSize) throw new Error("Encrypted evidence is too large");
  const storage = config();
  if (storage.kind === "s3") {
    try {
      await storage.client.send(new PutObjectCommand({ Bucket: storage.bucket, Key: key, Body: bytes,
        ContentType: "application/octet-stream", IfNoneMatch: "*" }));
    } finally { storage.client.destroy(); }
  } else {
    await mkdir(storage.directory, { recursive: true, mode: 0o700 });
    await writeFile(path.join(storage.directory, key), bytes, { flag: "wx", mode: 0o600 });
  }
}

export async function getPrivateBlob(key: string) {
  checkedKey(key);
  const storage = config();
  if (storage.kind === "s3") {
    try {
      const result = await storage.client.send(new GetObjectCommand({ Bucket: storage.bucket, Key: key }));
      if (!result.Body || (result.ContentLength ?? 0) > maxEncryptedSize) throw new Error("Encrypted evidence is unavailable");
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of result.Body as AsyncIterable<Uint8Array>) {
        size += chunk.length;
        if (size > maxEncryptedSize) throw new Error("Encrypted evidence is too large");
        chunks.push(Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    } finally { storage.client.destroy(); }
  }
  return readFile(path.join(storage.directory, key));
}

export async function deletePrivateBlob(key: string) {
  checkedKey(key);
  const storage = config();
  if (storage.kind === "s3") {
    try { await storage.client.send(new DeleteObjectCommand({ Bucket: storage.bucket, Key: key })); }
    finally { storage.client.destroy(); }
  }
  else await unlink(path.join(storage.directory, key));
}
