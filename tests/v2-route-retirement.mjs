import assert from 'node:assert/strict';

const origin = 'http://127.0.0.1:3478';
const get = path => fetch(`${origin}${path}`,{redirect:'manual'});
for (const [path,heading] of [
  ['/','Find the right care, with confidence'],['/pro','A calmer way to run your independent practice'],
  ['/privacy','Your privacy'],['/terms','Booking terms'],['/help','Booking help'],
  ['/verification','Practitioner verification'],['/v2/marketplace','Find an independent practitioner'],
]) {
  const response = await get(path);
  assert.equal(response.status,200,`${path} returned ${response.status}`);
  assert.match(await response.text(),new RegExp(heading),path);
}
for (const [path,destination] of [
  ['/pricing','/pro#pricing'],
  ['/clinics','/v2/marketplace'],['/find-care','/v2/marketplace'],
  ['/for-providers','/pro/signup'],['/access','/signin'],
]) {
  const response = await get(path);
  assert.ok([307,308].includes(response.status),`${path} did not redirect`);
  assert.ok(response.headers.get('location')?.endsWith(destination));
}
for (const path of ['/api/jobs/recover','/api/queues/booking','/clinics/old-clinic/old-doctor/book',
  '/platform/verification','/reception/new'])
  assert.equal((await get(path)).status,404,`${path} must not execute a legacy route`);
const robots = await get('/robots.txt');
assert.equal(robots.status,200);
assert.match(await robots.text(),/Disallow: \/$/m);
console.log('Verified V2 public routes, legacy redirects, removed clinic/worker routes and preview crawl denial');
