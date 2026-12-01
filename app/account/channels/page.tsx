import Link from "next/link";
import { notFound } from "next/navigation";
import { PatientFrame } from "@/components/booking/patient-frame";
import { Notice, Button } from "@/components/ui/foundations";
import { requirePatientPage } from "@/lib/booking/session";
import {
  channelPermissions,
  channelsEnabled,
} from "@/lib/booking/channel-preferences";
import { updateChannel } from "@/app/channel-actions";
export const metadata = {
  title: "Communication permissions | MedBook",
  robots: { index: false },
};
const labels = {
  sms: "SMS appointment updates",
  whatsapp: "WhatsApp appointment updates",
  marketing: "Practice news and offers",
};
export default async function ChannelSettings({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; changed?: string }>;
}) {
  const actor = await requirePatientPage("/account/channels");
  if (!channelsEnabled(actor)) notFound();
  const [records, q] = await Promise.all([
    channelPermissions(actor),
    searchParams,
  ]);
  return (
    <PatientFrame actor={actor} section="Account">
      <div className="portal-wrap">
        <Link className="portal-text" href="/account">
          Account settings
        </Link>
        <header className="portal-heading">
          <h1>Communication permissions</h1>
          <p>
            Choose separately for this clinic. You can withdraw any permission
            here.
          </p>
        </header>
        {q.saved && <Notice>Preference saved.</Notice>}
        {q.changed && (
          <Notice tone="danger">
            Check the saved phone in Account settings and confirm your choice.
          </Notice>
        )}
        <div className="portal-card-stack">
          {Object.entries(labels).map(([channel, label]) => {
            const row = records.find((r) => r.channel === channel);
            const active = row && row.state !== "withdrawn" && row.current;
            return (
              <section key={channel} className="portal-panel">
                <h2>{label}</h2>
                <p>
                  {channel === "marketing"
                    ? "Give the clinic permission to contact you separately about practice news and offers. Your choice does not affect appointments."
                    : "Receive a general notice to check your MedBook account. Your clinic must verify your saved phone with you before delivery."}
                </p>
                <form action={updateChannel} className="portal-form">
                  <input type="hidden" name="channel" value={channel} />
                  <input
                    type="hidden"
                    name="command"
                    value={active ? "withdraw" : "request"}
                  />
                  {active ? (
                    <p>
                      {row.state === "requested"
                        ? "Awaiting clinic verification"
                        : "Permission recorded"}
                    </p>
                  ) : (
                    <label>
                      <input type="checkbox" name="consent" required /> I agree
                      to {label.toLowerCase()} from this clinic.
                    </label>
                  )}
                  <Button variant="secondary">
                    {active ? "Withdraw permission" : "Save permission"}
                  </Button>
                </form>
              </section>
            );
          })}
        </div>
      </div>
    </PatientFrame>
  );
}
