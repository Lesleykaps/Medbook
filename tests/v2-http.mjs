import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const origin = 'http://127.0.0.1:3478';
const mailDir = path.resolve('.medbook/v2-mail');
async function post(action, fields, cookie) {
  const response = await fetch(`${origin}/api/v2/auth/${action}`, {
    method: 'POST', redirect: 'manual',
    headers: { origin, 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) },
    body: new URLSearchParams(fields),
  });
  return response;
}
async function latestToken(address) {
  const files = await readdir(mailDir);
  const matches = await Promise.all(files.map(async name => ({ text: await readFile(path.join(mailDir, name), 'utf8'),
    modified: (await stat(path.join(mailDir, name))).mtimeMs })));
  const relevant = matches.filter(item => item.text.startsWith(`To: ${address}\n`)).sort((a, b) => a.modified - b.modified);
  assert.ok(relevant.length, `No preview mail for ${address}`);
  const token = relevant.at(-1).text.match(/[?&]token=([^\s]+)/)?.[1];
  assert.ok(token);
  return token;
}
async function flow(kind) {
  const address = `${kind}-${Date.now()}@example.test`;
  const action = kind === 'patient' ? 'register-patient' : 'register-practitioner';
  const fields = { name: `${kind} Example`, email: address, password: 'correct horse battery staple', terms: 'on', phone: '+263771234567' };
  let response = await post(action, fields);
  assert.equal(response.status, 303);
  assert.match(response.headers.get('location'), /\/verify-email\?sent=1$/);
  response = await post(action, fields);
  assert.match(response.headers.get('location'), /error=exists$/);
  response = await post('signin', { email: address, password: fields.password });
  assert.equal(response.status, 303);
  assert.equal(new URL(response.headers.get('location')).origin, origin);
  assert.match(response.headers.get('location'), /error=unverified$/);
  const verificationToken = await latestToken(address);
  response = kind === 'patient' ? await fetch(`${origin}/api/v2/auth/verify`, { method: 'POST', redirect: 'manual',
    headers: { origin: 'null', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token: verificationToken }) }) : await post('verify', { token: verificationToken });
  assert.equal(response.status, 303);
  assert.equal(new URL(response.headers.get('location')).origin, origin);
  response = await post('verify', { token: verificationToken });
  assert.match(response.headers.get('location'), /error=expired$/);
  response = await post('signin', { email: address, password: 'wrong password' });
  assert.match(response.headers.get('location'), /error=invalid$/);
  response = await post('signin', { email: address, password: fields.password });
  assert.equal(response.status, 303);
  const cookie = response.headers.get('set-cookie')?.split(';')[0];
  assert.match(cookie, /^medbook_v2_session=/);
  assert.match(response.headers.get('set-cookie'), /HttpOnly/);
  assert.match(response.headers.get('set-cookie'), /SameSite=lax/i);
  response = await fetch(`${origin}/v2/account`, { headers: { cookie }, redirect: 'manual' });
  assert.equal(response.status, 200);
  assert.match(await response.text(), new RegExp(kind === 'patient' ? 'Patient account' : 'MedBook Pro'));
  const profileResponse = await fetch(`${origin}/api/v2/practitioner/profile`, { method: 'POST', redirect: 'manual',
    headers: { origin, 'content-type': 'application/x-www-form-urlencoded', cookie },
    body: new URLSearchParams({ publicName: 'Dr Example', title: 'General practitioner', biography: 'Private practice profile.' }),
  });
  if (kind === 'practitioner') {
    assert.equal(profileResponse.status, 303);
    const serviceResponse = await fetch(`${origin}/api/v2/practitioner/service`, { method: 'POST', redirect: 'manual',
      headers: { origin, 'content-type': 'application/x-www-form-urlencoded', cookie },
      body: new URLSearchParams({ name: 'Consultation', description: 'General visit', durationMinutes: '30', feeMajor: '25.00', currency: 'USD' }),
    });
    assert.equal(serviceResponse.status, 303);
    const availabilityResponse = await fetch(`${origin}/api/v2/practitioner/availability`, { method: 'POST', redirect: 'manual',
      headers: { origin, 'content-type': 'application/x-www-form-urlencoded', cookie },
      body: new URLSearchParams({ weekday: '1', startsLocal: '09:00', endsLocal: '17:00' }),
    });
    assert.equal(availabilityResponse.status, 303);
    response = await fetch(`${origin}/v2/onboarding`, { headers: { cookie }, redirect: 'manual' });
    assert.equal(response.status, 200);
    const onboardingHtml = await response.text();
    assert.match(onboardingHtml, /Private practice profile/);
    assert.match(onboardingHtml, /Consultation/);
    assert.match(onboardingHtml, /Monday/);
  } else {
    assert.equal(profileResponse.status, 403);
    const serviceResponse = await fetch(`${origin}/api/v2/practitioner/service`, { method: 'POST', redirect: 'manual',
      headers: { origin, 'content-type': 'application/x-www-form-urlencoded', cookie },
      body: new URLSearchParams({ name: 'Intrusion', description: '', durationMinutes: '30', feeMajor: '0', currency: 'USD' }),
    });
    assert.equal(serviceResponse.status, 403);
    const availabilityResponse = await fetch(`${origin}/api/v2/practitioner/availability`, { method: 'POST', redirect: 'manual',
      headers: { origin, 'content-type': 'application/x-www-form-urlencoded', cookie },
      body: new URLSearchParams({ weekday: '1', startsLocal: '09:00', endsLocal: '17:00' }),
    });
    assert.equal(availabilityResponse.status, 403);
  }
  response = await post('recover', { email: address });
  assert.equal(response.status, 303);
  response = kind === 'patient' ? await fetch(`${origin}/api/v2/auth/reset`, { method: 'POST', redirect: 'manual',
    headers: { origin: 'null', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token: await latestToken(address), password: 'another correct horse battery' }) })
    : await post('reset', { token: await latestToken(address), password: 'another correct horse battery' });
  assert.equal(response.status, 303);
  assert.equal(new URL(response.headers.get('location')).origin, origin);
  response = await fetch(`${origin}/v2/account`, { headers: { cookie }, redirect: 'manual' });
  assert.equal(response.status, 307);
  assert.match(response.headers.get('location'), /\/signin$/);
  response = await post('signin', { email: address, password: 'another correct horse battery' });
  assert.equal(response.status, 303);
  response = await post('signout', {}, response.headers.get('set-cookie')?.split(';')[0]);
  assert.equal(response.status, 303);
  console.log(`${kind}: registration, verification, sign-in, reset, session revocation, sign-out passed`);
}

let response = await post('signin', { email: 'nobody@example.test', password: 'wrong' });
assert.match(response.headers.get('location'), /error=invalid$/);
response = await post('register-patient', { name: 'No Terms', email: 'noterms@example.test', password: 'correct horse battery staple' });
assert.match(response.headers.get('location'), /error=invalid$/);
response = await fetch(`${origin}/api/v2/auth/signin`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'email=x' });
assert.equal(response.status, 403);
response = await fetch(`${origin}/api/v2/auth/signin`, { method: 'POST', headers: { origin: 'not-an-origin', 'content-type': 'application/x-www-form-urlencoded' }, body: 'email=x' });
assert.equal(response.status, 403);
response = await fetch(`${origin}/api/v2/auth/signin`, { method: 'POST', headers: { origin: 'null', 'content-type': 'application/x-www-form-urlencoded' }, body: 'email=x' });
assert.equal(response.status, 403);
response = await fetch(`${origin}/v2/account`, { redirect: 'manual' });
assert.equal(response.status, 307);
await flow('patient');
await flow('practitioner');
