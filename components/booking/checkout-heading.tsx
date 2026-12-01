import type { Ref } from "react";
import { money, type CheckoutService } from "@/lib/booking/types";

export function CheckoutHeading({ service, reviewing = false, headingRef }: {
  service: CheckoutService;
  reviewing?: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const requested = service.booking_mode === "request";
  const title = reviewing
    ? (requested ? "Review your request" : "Review your appointment")
    : (requested ? "Request an appointment" : "Book an appointment");
  return (
    <header className="dd-book-head">
      <p className="dd-step">Step {reviewing ? "2" : "1"} of 2</p>
      <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
      <p>{service.doctor} <span aria-hidden="true">·</span> {service.clinic}, {service.city}</p>
    </header>
  );
}

export function CheckoutServiceSummary({ service }: { service: CheckoutService }) {
  return (
    <div className="dd-book-service">
      <strong>{service.visit}</strong>
      <span>{service.minutes} minutes · {money(service.fee_cents)}</span>
    </div>
  );
}
