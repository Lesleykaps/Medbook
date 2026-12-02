import Link from "next/link";
import { MedbookBrand } from "./brand";

const groups = [
  {
    title: "Patients",
    links: [
      ["Find a doctor", "/find-care"],
      ["Browse clinics", "/clinics"],
      ["My appointments", "/appointments"],
    ],
  },
  {
    title: "Practices",
    links: [
      ["MedBook Pro", "/for-providers"],
      ["Practice plans", "/pricing"],
      ["Activate a staff invitation", "/access/activate"],
    ],
  },
  {
    title: "Help",
    links: [
      ["Booking help", "/help"],
      ["Contact", "/contact"],
      ["Verification", "/verification"],
    ],
  },
  {
    title: "Policies",
    links: [
      ["Privacy", "/privacy"],
      ["Terms", "/terms"],
      ["Accessibility", "/accessibility"],
    ],
  },
];
export function CareFooter() {
  return (
    <footer className="care-footer">
      <div className="care-footer-grid">
        <div>
          <MedbookBrand />
          <p>Healthcare booking in Zimbabwe.</p>
          <small>Central Africa Time (UTC+2)</small>
        </div>
        {groups.map(({ title, links }) => (
          <nav key={title} aria-label={title + " footer links"}>
            <h2>{title}</h2>
            {links.map(([name, url]) => (
              <Link key={url} href={url}>
                {name}
              </Link>
            ))}
          </nav>
        ))}
      </div>
    </footer>
  );
}
