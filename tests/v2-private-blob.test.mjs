import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { deletePrivateBlob, getPrivateBlob, putPrivateBlob } from '../lib/v2/private-blob.ts';

const directory = await mkdtemp(path.join(tmpdir(), 'medbook-v2-blob-'));
after(async () => rm(directory, { recursive: true, force: true }));
const key = `${randomUUID()}.enc`;
const body = Buffer.from('fictional encrypted document');

test('local private evidence is exact-key only and rejects overwrites', async () => {
  process.env.MEDBOOK_V2_EVIDENCE_DIR = directory;
  delete process.env.MEDBOOK_V2_STORAGE_BACKEND;
  await putPrivateBlob(key, body);
  assert.deepEqual(await getPrivateBlob(key), body);
  await assert.rejects(putPrivateBlob(key, body));
  await assert.rejects(getPrivateBlob('../secret'));
  await deletePrivateBlob(key);
  await assert.rejects(getPrivateBlob(key));
  const mode = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try { await assert.rejects(putPrivateBlob(key, body), /not configured/); }
  finally { if (mode === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = mode; }
});

test('private S3 adapter signs put/get/delete and fails closed without credentials', async () => {
  const objects = new Map();
  const server = createServer(async (request, response) => {
    if (!request.headers.authorization?.startsWith('AWS4-HMAC-SHA256 ')) {
      response.writeHead(403).end();
      return;
    }
    const objectKey = new URL(request.url, 'http://127.0.0.1').pathname.split('/').at(-1);
    if (request.method === 'PUT') {
      if (objects.has(objectKey)) { response.writeHead(412).end(); return; }
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      objects.set(objectKey, Buffer.concat(chunks));
      response.writeHead(200).end();
    } else if (request.method === 'GET' && objects.has(objectKey)) {
      response.writeHead(200, { 'content-length': objects.get(objectKey).length }).end(objects.get(objectKey));
    } else if (request.method === 'DELETE') {
      objects.delete(objectKey);
      response.writeHead(204).end();
    } else response.writeHead(404).end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  process.env.MEDBOOK_V2_STORAGE_BACKEND = 's3';
  process.env.MEDBOOK_V2_STORAGE_BUCKET = 'private-test';
  process.env.MEDBOOK_V2_STORAGE_ENDPOINT = `http://127.0.0.1:${port}`;
  process.env.MEDBOOK_V2_STORAGE_REGION = 'us-east-1';
  process.env.MEDBOOK_V2_STORAGE_ACCESS_KEY_ID = 'test-key';
  process.env.MEDBOOK_V2_STORAGE_SECRET_ACCESS_KEY = 'test-secret';
  try {
    const remoteKey = `payment-${randomUUID()}.enc`;
    await putPrivateBlob(remoteKey, body);
    assert.deepEqual(await getPrivateBlob(remoteKey), body);
    await assert.rejects(putPrivateBlob(remoteKey, body));
    await deletePrivateBlob(remoteKey);
    await assert.rejects(getPrivateBlob(remoteKey));
    delete process.env.MEDBOOK_V2_STORAGE_SECRET_ACCESS_KEY;
    await assert.rejects(putPrivateBlob(remoteKey, body), /not configured/);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
