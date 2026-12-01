import { notFound } from "next/navigation";
import { Button, Notice } from "@/components/ui/foundations";
import { requireRole } from "@/lib/booking/session";
import {
  channelDesk,
  channelsEnabled,
} from "@/lib/booking/channel-preferences";
import { updateChannel } from "@/app/channel-actions";
export const metadata = { title: "Mobile notice permissions | MedBook Pro" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; changed?: string }>;
}) {
  const actor = await requireRole("admin");
  if (!channelsEnabled(actor)) notFound();
  const [{ pending, deliveries }, q] = await Promise.all([
    channelDesk(actor),
    searchParams,
  ]);
  return (
    <div className="portal-wrap">
      <header className="portal-heading">
        <h1>Mobile notice permissions</h1>
        <p>
          Confirm a number only after the patient has demonstrated control of it
          to the clinic.
        </p>
      </header>
      {q.saved && <Notice>Verification recorded.</Notice>}
      {q.changed && (
        <Notice tone="danger">
          This preference changed or the verification is incomplete.
        </Notice>
      )}
      <section className="portal-panel">
        <h2>Awaiting verification</h2>
        {!pending.length && <p>No permissions awaiting review.</p>}
        {pending.map((p) => (
          <form
            className="portal-form"
            key={p.account_id + p.channel}
            action={updateChannel}
          >
            <h3>
              {p.name} · {p.channel}
            </h3>
            <p>{p.phone}</p>
            <input type="hidden" name="channel" value={p.channel} />
            <input type="hidden" name="account" value={p.account_id} />
            <input type="hidden" name="phone" value={p.phone} />
            <input type="hidden" name="command" value="confirm" />
            <label>
              <input type="checkbox" name="verified" required /> I verified this
              patient controls the displayed number.
            </label>
            <Button variant="secondary">Confirm number</Button>
          </form>
        ))}
      </section>
      <section className="portal-panel">
        <h2>Deliveries this month</h2>
        {deliveries.length ? (
          <ul>
            {deliveries.map((row) => (
              <li key={row.channel + row.state}>
                {row.channel} · {row.state} · {row.count}
              </li>
            ))}
          </ul>
        ) : (
          <p>No mobile messages dispatched.</p>
        )}
        <p>
          For an uncertain delivery, check the provider log before contacting
          the patient again.
        </p>
      </section>
    </div>
  );
}
