import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button, Notice } from "@/components/ui/foundations";
import { AssistedForm } from "@/components/booking/assisted-form";
import { requireReception } from "@/lib/booking/session";
import {
  receptionServices,
  receptionTimes,
  receptionClinic,
} from "@/lib/booking/reception";
import { emailModeFor } from "@/lib/booking/store";
export const metadata = { title: "New appointment | MedBook Pro" };
export default async function NewVisit({
  searchParams,
}: {
  searchParams: Promise<{ service?: string }>;
}) {
  const [actor, q] = await Promise.all([
    requireReception("/reception/new"),
    searchParams,
  ]);
  const [services, clinic] = await Promise.all([
    receptionServices(actor),
    receptionClinic(actor),
  ]);
  const service = q.service
    ? services.find((s) => s.slug === q.service)
    : services[0];
  const times = service ? await receptionTimes(actor, service.slug) : [];
  return (
    <div className="desk-page">
      <Link className="desk-back" href="/reception" prefetch={false}>
        <ArrowLeft size={16} aria-hidden="true" />
        Daily queue
      </Link>
      <header className="desk-heading">
        <h1>New appointment</h1>
      </header>
      {services.length > 1 && (
        <form className="desk-filters" action="/reception/new">
          <label>
            Practitioner and service
            <select name="service" defaultValue={service?.slug}>
              {services.map((s) => (
                <option value={s.slug} key={s.slug}>
                  {s.doctor} · {s.visit}
                </option>
              ))}
            </select>
          </label>
          <Button variant="secondary" type="submit">
            Choose service
          </Button>
        </form>
      )}
      {service && clinic && times.length ? (
        <AssistedForm
          key={service.slug}
          service={service}
          times={times}
          clinic={clinic.name}
          whatsapp={clinic.whatsapp}
          emailAvailable={!!emailModeFor(actor)}
        />
      ) : (
        <Notice tone="warning">
          No bookable times for this selection. Check the clinic’s published
          hours.
        </Notice>
      )}
    </div>
  );
}
