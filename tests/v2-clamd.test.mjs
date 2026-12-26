import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { scanWithClamd } from '../lib/v2/clamd.ts';

test('ClamAV clean, malicious and unavailable verdicts fail closed', async () => {
  let answer = 'stream: OK\0';
  const server = createServer(socket => {
    const chunks = [];
    socket.on('data', chunk => {
      chunks.push(chunk);
      const request = Buffer.concat(chunks);
      if (request.length < 20 || !request.subarray(0,10).equals(Buffer.from('zINSTREAM\0'))) return;
      const size = request.readUInt32BE(10);
      if (request.length < 14 + size + 4) return;
      assert.equal(request.subarray(14,14+size).toString(), 'fictional document');
      socket.write(answer);
    });
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  process.env.MEDBOOK_V2_CLAMD_PORT = String(server.address().port);
  try {
    assert.equal(await scanWithClamd(Buffer.from('fictional document')), 'clean');
    answer = 'stream: Eicar-Test-Signature FOUND\0';
    assert.equal(await scanWithClamd(Buffer.from('fictional document')), 'rejected');
    answer = 'stream: scanner error\0';
    assert.equal(await scanWithClamd(Buffer.from('fictional document')), 'quarantined');
  } finally { await new Promise(resolve => server.close(resolve)); }
  assert.equal(await scanWithClamd(Buffer.from('fictional document')), 'quarantined');
});
