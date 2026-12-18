import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright-core';
import pg from 'pg';
import { currentCode } from '../lib/v2/admin-factor.ts';

const origin = process.env.MEDBOOK_V2_TEST_ORIGIN || 'http://127.0.0.1:3478';
const chrome = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find(existsSync);
assert.ok(chrome, 'A local Chromium browser is required for accessibility acceptance');
const cfg = JSON.parse(readFileSync('.medbook/v2-preview/config.json','utf8'));
const accounts = JSON.parse(readFileSync('.medbook/v2-preview/test-accounts.json','utf8'));
const db = new pg.Client({host:'127.0.0.1',port:cfg.port,user:'medbook',password:cfg.ownerPassword,database:'postgres'});
await db.connect();
const listing = (await db.query(`SELECT p.slug,s.id FROM medbook_v2.practitioner_workspaces p
  JOIN medbook_v2.services s ON s.practitioner_id=p.id AND s.active
  WHERE p.public_name='Dr Amara Moyo' AND p.publication_enabled LIMIT 1`)).rows[0];
assert.ok(listing, 'Fictional approved practitioner is needed for booking accessibility');
let reviewPath;
for (let offset=3;offset<40 && !reviewPath;offset++) {
  const date = new Date(Date.now()+offset*86400000);
  if (date.getUTCDay()!==1) continue;
  const day = date.toISOString().slice(0,10);
  const response = await fetch(`${origin}/api/v2/booking/slots?slug=${listing.slug}&service=${listing.id}&day=${day}`);
  if (!response.ok) continue;
  const slot = (await response.json()).slots[0];
  if (slot) reviewPath = `/v2/book/${listing.slug}/review?serviceId=${listing.id}&startsAt=${encodeURIComponent(slot.startsAt)}`;
}
assert.ok(reviewPath,'An actual available booking slot is needed for mobile review');
for (const account of [accounts.patient,accounts.approved,accounts.administrator])
  await db.query("UPDATE medbook_v2.auth_attempts SET window_start=now()-interval '16 minutes' WHERE key_hash=$1",
    [createHash('sha256').update(`signin:${account.email}`).digest()]);

async function session(account,admin=false) {
  const response = await fetch(`${origin}/api/v2/auth/signin`,{method:'POST',redirect:'manual',
    headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({email:account.email,password:account.password})});
  assert.equal(response.status,303,`sign-in for ${account.email}`);
  const cookie = response.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie,`session for ${account.email}`);
  if (admin) {
    await db.query(`UPDATE medbook_v2.admin_factors SET last_totp_step=-1 WHERE user_id=
      (SELECT id FROM medbook_v2.users WHERE email=$1)`,[account.email]);
    const mfa = await fetch(`${origin}/api/v2/verification/mfa`,{method:'POST',redirect:'manual',
      headers:{origin,cookie,'content-type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({code:currentCode(account.authenticatorSecret)})});
    assert.match(mfa.headers.get('location')||'',/\/v2\/admin$/,`MFA for ${account.email}`);
  }
  return cookie;
}

async function scan(page,pathname,width) {
  const response = await page.goto(`${origin}${pathname}`,{waitUntil:'networkidle'});
  assert.equal(response?.status(),200,`${pathname} renders`);
  const result = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  assert.equal(result.violations.length,0,`${width}px ${pathname}: ${result.violations.map(v=>`${v.id}: ${v.nodes.map(n=>n.target.join(' ')).join(', ')}`).join('; ')}`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),`${width}px ${pathname} fits viewport`);
  if (pathname === '/pro') {
    const body = await page.locator('body').innerText();
    assert.match(body,/USD 40 \/ month/);
    assert.match(body,/14-day free trial/);
    assert.match(body,/first eligible publication/);
  }
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()),'Skip to main content',`${width}px ${pathname} skip link first`);
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.id),'main-content',`${width}px ${pathname} skip target`);
}

const browser = await chromium.launch({executablePath:chrome,headless:true,args:['--no-sandbox']});
try {
  for (const width of [1280,390]) {
    const context = await browser.newContext({viewport:{width,height:900}});
    const page = await context.newPage();
    const paths = ['/', '/pro', '/v2/marketplace', '/signin', '/register', '/pro/signup',
      '/forgot-password', `/v2/book/${listing.slug}?serviceId=${listing.id}`,reviewPath];
    for (const pathname of paths) await scan(page,pathname,width);
    await context.close();
    for (const [account,admin,rolePaths] of [
      [accounts.patient,false,['/v2/patient','/v2/patient/settings']],
      [accounts.approved,false,['/v2/pro','/v2/pro/subscription','/v2/onboarding']],
      [accounts.administrator,true,['/v2/admin','/v2/admin/verification','/v2/admin/billing']],
    ]) {
      const roleContext = await browser.newContext({viewport:{width,height:900}});
      const cookie = await session(account,admin);
      const [name,value] = cookie.split('=');
      await roleContext.addCookies([{name,value,url:origin}]);
      const rolePage = await roleContext.newPage();
      for (const pathname of rolePaths) await scan(rolePage,pathname,width);
      await roleContext.close();
    }
  }
  console.log('WCAG A/AA axe scan, viewport fit and keyboard skip navigation passed on 17 public, booking, patient, practitioner and admin pages at desktop and 390px; Pro pricing verified');
} finally { await browser.close(); await db.end(); }
