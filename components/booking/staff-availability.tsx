import { SpecialHours } from "./special-hours";
import "@/app/practice/practice.css";
import { Clock3, MapPin } from "lucide-react";
import { notFound } from "next/navigation";
import { availabilityFor } from "@/lib/booking/availability";
import type { Actor } from "@/lib/booking/types";
import { AvailabilityEditor } from "./availability-editor";

export async function StaffAvailability({ actor, doctor }: { actor: Actor; doctor?: string }) {
  const { calendar, clinician, clinicians } = await availabilityFor(actor, doctor);
  if (doctor !== undefined && !clinician) notFound();
  return (
    <>
      <header className="staff-pagehead">
        <div>
          <h1>Availability</h1>
          {clinician && <p><MapPin size={16} aria-hidden="true" />{clinician.name} · {clinician.clinic}</p>}
        </div>
        <span className="staff-timezone"><Clock3 size={15} aria-hidden="true" /> Harare time (CAT)</span>
      </header>
      {clinicians.length > 1 && (
        <form className="availability-picker" action={actor.role==="doctor" ? "/doctor/availability" : "/admin/availability"}>
          <label htmlFor="calendar-doctor">Doctor</label>
          <select id="calendar-doctor" name="doctor" defaultValue={clinician?.id}>
            {clinicians.map((d) => <option key={d.id} value={d.id}>{d.name} · {d.clinic}</option>)}
          </select>
          <button className="staff-secondary" type="submit">View calendar</button>
        </form>
      )}
      {clinician && calendar
        ? <><AvailabilityEditor key={clinician.id+"-"+calendar.revision} clinician={clinician.id} calendar={calendar} role={actor.role === "admin" ? "admin" : "doctor"} />{!actor.demo&&<SpecialHours actor={actor} id={clinician.id} revision={calendar.revision}/>}</>
        : <p>No doctors have been added to this clinic yet.</p>}
    </>
  );
}
