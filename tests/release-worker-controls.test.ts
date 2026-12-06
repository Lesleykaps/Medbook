import assert from "node:assert/strict";
import { after, test } from "node:test";
import { db, closePool, poolFor } from "../lib/booking/database";
import { bookingWorkerHealth, monitorAuthorized } from "../lib/booking/worker-health";
import { actorFor, book, newPreview, slotsFor } from "../lib/booking/store";
import { runBookingJobs } from "../scripts/booking-worker.mjs";
import { checkBookingWorker } from "../scripts/booking-worker-monitor.mjs";
import { verifyReleaseCandidate } from "../scripts/release-check.mjs";

after(closePool);

test("the restricted worker health check ignores future, backoff and obsolete notices and sees overdue work and a recent failure", async () => {
  const actor = (await actorFor(await newPreview()))!;
  const slot = (await slotsFor(actor,"doctor")).find(s=>s.state==="open" && Date.parse(s.starts_at)>Date.now()+2*86_400_000)!;
  const ref = await book(actor,slot.id,"dr-tendai-moyo");
  const worker = poolFor(process.env.MEDBOOK_WORKER_DATABASE_URL);
  const health = () => bookingWorkerHealth(worker, actor.workspace);
  const safe = await health();
  assert.equal(safe.status,"healthy");
  await db().query(
    "UPDATE appointment_notifications SET status='scheduled',due_at=now()-interval '1 hour',next_attempt_at=now()+interval '5 minutes' WHERE workspace_id=$1 AND reference=$2 AND kind='confirmation'",
    [actor.workspace,ref],
  );
  assert.equal((await health()).status,"healthy");
  await db().query(
    "UPDATE appointment_notifications SET next_attempt_at=now()-interval '11 minutes' WHERE workspace_id=$1 AND reference=$2 AND kind='confirmation'",
    [actor.workspace,ref],
  );
  const overdue = await health();
  assert.equal(overdue.status,"degraded");
  assert.ok(overdue.oldestReadySeconds >= 10*60);
  assert.equal(overdue.readyCount,1);
  assert.ok(!JSON.stringify(overdue).includes(ref));
  assert.ok(!JSON.stringify(overdue).includes(actor.workspace));
  await runBookingJobs(worker,{workspace:actor.workspace,fetcher:async()=>{throw new Error("No provider calls in worker health test.");}});
  assert.equal((await health()).status,"healthy");
  await db().query(
    "UPDATE appointment_notifications SET status='failed',updated_at=now() WHERE workspace_id=$1 AND reference=$2 AND kind='confirmation'",
    [actor.workspace,ref],
  );
  assert.equal((await health()).recentFailures,1);
  await db().query("UPDATE appointments SET revision=revision+1 WHERE workspace_id=$1 AND reference=$2",[actor.workspace,ref]);
  assert.equal((await health()).status,"healthy");
});

test("worker health authentication requires the separate long bearer secret", () => {
  const secret = "isolated-fixture-token-not-a-live-secret";
  assert.equal(monitorAuthorized("Bearer " + secret, secret),true);
  assert.equal(monitorAuthorized("Bearer " + "x".repeat(secret.length), secret),false);
  assert.equal(monitorAuthorized("Bearer " + secret),false);
  assert.equal(monitorAuthorized("Bearer short","short"),false);
});

test("the independent poller alerts when overdue or unreachable and sends no details from the health response", async () => {
  const origin="https://medbookzw.vercel.app", now=600_000;
  const config={origin,now,secret:"fictional-read-token-only-for-test",alertTo:"operator@example.test",from:"sender@example.test",sendKey:"fake-key"};
  const sent:{key:string|null,body:string}[]=[];
  async function trial(mode:"healthy"|"degraded"|"network"|"rejected") {
    return checkBookingWorker({...config,fetcher:async(input,init)=>{
      const url=String(input);
      const h=new Headers(init?.headers);
      assert.equal(init?.redirect,"error");
      if(url===origin+"/api/jobs/health") {
        assert.equal(h.get("authorization"),"Bearer "+config.secret);
        if(mode==="network") throw Error("unreachable");
        return Response.json({status:mode,notForwarded:"FICTIONAL-PRIVATE-REFERENCE"},{status:mode==="healthy"?200:503});
      }
      assert.equal(url,"https://api.resend.com/emails");
      assert.equal(h.get("authorization"),"Bearer fake-key");
      sent.push({key:h.get("idempotency-key"),body:String(init?.body)});
      assert.deepEqual(JSON.parse(String(init?.body)).to,["operator@example.test"]);
      assert.doesNotMatch(String(init?.body),/FICTIONAL-PRIVATE-REFERENCE|fictional-read-token/);
      return new Response(null,{status:mode==="rejected"?503:200});
    }});
  }
  assert.deepEqual(await trial("healthy"),{status:"healthy"});
  assert.equal(sent.length,0);
  assert.deepEqual(await trial("degraded"),{status:"degraded"});
  assert.deepEqual(await trial("network"),{status:"unreachable"});
  assert.deepEqual(sent[0],sent[1]);
  await assert.rejects(trial("rejected"),/could not send/);
  await assert.rejects(checkBookingWorker({...config,origin:"https://example.test",fetcher:async()=>{throw Error("should not call");}}),/invalid/);
});

test("release preflight requires successful main CI and critical jobs for the exact SHA", async () => {
  const sha="a".repeat(40), repo="fixture/medbook";
  const run={head_sha:sha,head_branch:"main",event:"push",head_repository:{full_name:repo},status:"completed",conclusion:"success",id:100,run_attempt:2};
  const steps=["Booking lifecycle, guest recovery and clinic isolation", "Published and patient routes"].map(name=>({name,status:"completed",conclusion:"success"}));
  const job={name:"verify",head_sha:sha,status:"completed",conclusion:"success",steps};
  const call=(r={...run},j={...job})=>verifyReleaseCandidate({repo,sha,token:"fake-token",fetcher:async input=>{
    const url=new URL(String(input));
    assert.equal(url.hostname,"api.github.com");
    if(url.pathname.endsWith("/check.yml/runs")) {
      assert.equal(url.searchParams.get("head_sha"),sha);
      return Response.json({workflow_runs:[r]});
    }
    assert.match(url.pathname,/runs\/100\/attempts\/2\/jobs$/);
    return Response.json({jobs:[j]});
  }});
  assert.equal(await call(),"https://github.com/fixture/medbook/actions/runs/100");
  await assert.rejects(call({...run,head_sha:"b".repeat(40)}),/does not have/);
  await assert.rejects(call({...run,head_branch:"foreign"}),/does not have/);
  await assert.rejects(call({...run,conclusion:"failure"}),/does not have/);
  await assert.rejects(call(run,{...job,status:"queued"}),/did not pass/);
  await assert.rejects(call(run,{...job,steps:[]}),/missing successful critical/);
});
