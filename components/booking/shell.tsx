import Link from "next/link";
import {
  Activity,
  CalendarDays,
  ClipboardList,
  HeartPulse,
  LayoutGrid,
  MapPin,
  PanelLeft,
  Stethoscope,
  UserRound,
} from "lucide-react";
import { PatientFrame } from "./patient-frame";
import { switchView } from "@/app/booking-actions";
import { roleHome, type Actor, type Role } from "@/lib/booking/types";

const roles = [
  { id: "patient", label: "Patient portal", icon: HeartPulse },
  { id: "doctor", label: "Doctor schedule", icon: Stethoscope },
  { id: "admin", label: "Admin appointments", icon: ClipboardList },
] as const;
const titles: Record<Role, string> = {
  receptionist: "Reception",
  patient: "Patient portal",
  doctor: "Doctor workspace",
  admin: "Admin workspace",
};
export function BookingShell({
  actor,
  section,
  reference,
  children,
}: {
  actor: Actor;
  section: string;
  reference?: string;
  children: React.ReactNode;
}) {
  if (actor.role === "patient")
    return (
      <PatientFrame actor={actor} section={section}>
        {children}
      </PatientFrame>
    );
  const nav = [
    {
      text: actor.role === "doctor" ? "My schedule" : "Appointments",
      href: roleHome[actor.role],
      icon: actor.role === "doctor" ? CalendarDays : ClipboardList,
    },
  ];
  return (
    <div className="mb-shell">
      <aside className="mb-rail">
        <Link
          className="mb-brand"
          href={roleHome[actor.role]}
          aria-label="MedBook home"
        >
          <span className="mb-mark">
            <Activity size={25} />
          </span>
          MedBook<span className="mb-brand-dot">.</span>
        </Link>
        <nav className="mb-mainnav" aria-label="Workspace navigation">
          <p className="mb-group-label">{titles[actor.role]}</p>
          {nav.map(({ text, href, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={section === text ? "page" : undefined}
              className={section === text ? "is-active" : ""}
            >
              <Icon size={18} />
              {text}
            </Link>
          ))}
        </nav>
        {actor.demo && (
          <div className="mb-switch">
            <p className="mb-group-label">
              <LayoutGrid size={14} /> Preview workspaces
            </p>
            {roles.map(({ id, label, icon: Icon }) => (
              <form action={switchView} key={id}>
                <input type="hidden" name="view" value={id} />
                {reference && id !== "patient" && (
                  <input type="hidden" name="reference" value={reference} />
                )}
                <button type="submit" aria-pressed={id === actor.role}>
                  <Icon size={17} />
                  {label}
                  {id === actor.role && <span className="mb-live" />}
                </button>
              </form>
            ))}
          </div>
        )}
        <div className="mb-person">
          <span className="mb-avatar">
            {actor.name
              .replace("Dr. ", "")
              .split(" ")
              .map((s) => s[0])
              .join("")}
          </span>
          <span>
            <strong>{actor.name}</strong>
            <small>{actor.demo ? "Demo account" : titles[actor.role]}</small>
          </span>
        </div>
      </aside>
      <div className="mb-main">
        <header className="mb-topbar">
          <span>
            <PanelLeft size={17} />
            {titles[actor.role]} <span className="mb-sep">/</span>{" "}
            <b>{section}</b>
          </span>
          <span className="mb-city">
            <MapPin size={15} /> Zimbabwe · CAT
          </span>
        </header>
        <main className="mb-content">{children}</main>
        <footer className="mb-footer">
          <span>
            <HeartPulse size={15} /> MedBook Zimbabwe
          </span>
          <span>All times in Central Africa Time (UTC+2)</span>
        </footer>
      </div>
    </div>
  );
}
export function PageHeading({
  title,
  subtitle,
  icon,
}: {
  title: string;
  subtitle: string;
  icon?: boolean;
}) {
  return (
    <div className="mb-pageheading">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {icon && (
        <span className="mb-heading-icon">
          <UserRound />
        </span>
      )}
    </div>
  );
}
export function Status({
  value,
}: {
  value: "confirmed" | "cancelled" | "due" | "void";
}) {
  const labels = {
    confirmed: "Confirmed",
    cancelled: "Cancelled",
    due: "Due at clinic",
    void: "Voided",
  };
  return (
    <span className={"mb-status mb-status-" + value}>{labels[value]}</span>
  );
}
