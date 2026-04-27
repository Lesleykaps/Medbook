import { MapPin, Navigation, Car, Clock, Phone } from "lucide-react";
import type { Doctor } from "@/lib/data";

const streetByCity: Record<string, string> = {
  Harare: "Mazowe Street",
  Bulawayo: "Joshua Mqabuko Nkomo Street",
  Mutare: "Aerodrome Road",
  Borrowdale: "Whitwell Road",
  Avondale: "King George Road",
};

export function LocationTab({ doctor }: { doctor: Doctor }) {
  const street = streetByCity[doctor.city] ?? "Main Street";
  const fullAddress = `${doctor.location}, ${street}, ${doctor.city}, Zimbabwe`;
  const mapsHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    fullAddress
  )}`;

  return (
    <div className="grid lg:grid-cols-[1fr_360px] gap-6">
      {/* Map placeholder */}
      <div className="bg-card border border-white/[0.06] rounded-[12px] overflow-hidden">
        <div className="relative aspect-[16/10] bg-input">
          {/* faux map */}
          <div
            className="absolute inset-0 opacity-60"
            style={{
              backgroundImage:
                "radial-gradient(circle at 50% 50%, rgba(45,212,191,0.12), transparent 60%), linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.04) 1px, transparent 1px)",
              backgroundSize: "100% 100%, 32px 32px, 32px 32px",
            }}
          />
          {/* mock streets */}
          <svg
            className="absolute inset-0 w-full h-full opacity-30"
            viewBox="0 0 400 250"
            preserveAspectRatio="none"
            fill="none"
          >
            <path
              d="M0 90 L400 60"
              stroke="rgba(255,255,255,0.4)"
              strokeWidth="6"
            />
            <path
              d="M180 0 L220 250"
              stroke="rgba(255,255,255,0.4)"
              strokeWidth="6"
            />
            <path
              d="M0 180 L400 200"
              stroke="rgba(255,255,255,0.3)"
              strokeWidth="4"
            />
          </svg>
          {/* pin */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full">
            <div className="relative">
              <div className="absolute inset-0 rounded-full bg-accent/40 blur-xl scale-150" />
              <div className="relative grid place-items-center w-10 h-10 rounded-full bg-accent text-black shadow-[0_0_0_4px_rgba(45,212,191,0.3)]">
                <MapPin className="w-5 h-5" strokeWidth={2.5} />
              </div>
            </div>
          </div>
        </div>
        <div className="p-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06]">
          <div>
            <p className="font-display font-semibold text-white">
              {doctor.location}
            </p>
            <p className="text-xs text-white/50 mt-0.5">{fullAddress}</p>
          </div>
          <a
            href={mapsHref}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-accent text-black text-sm font-semibold hover:bg-accent-hover transition shadow-[0_0_0_1px_rgba(45,212,191,0.4),0_8px_24px_-8px_rgba(45,212,191,0.6)]"
          >
            <Navigation className="w-4 h-4" />
            Get Directions
          </a>
        </div>
      </div>

      {/* Info cards */}
      <div className="space-y-4">
        <InfoCard icon={<MapPin className="w-4 h-4" />} title="Address">
          <p className="text-sm text-white/80 leading-relaxed">{fullAddress}</p>
        </InfoCard>

        <InfoCard icon={<Car className="w-4 h-4" />} title="Parking">
          <p className="text-sm text-white/80 leading-relaxed">
            Free on-site parking available for patients. Wheelchair-accessible
            spots near the main entrance.
          </p>
        </InfoCard>

        <InfoCard icon={<Clock className="w-4 h-4" />} title="Before your visit">
          <p className="text-sm text-white/80 leading-relaxed">
            Please arrive <span className="font-semibold text-accent">10 minutes early</span>{" "}
            to complete check-in. Bring a photo ID and any previous medical
            records or prescriptions.
          </p>
        </InfoCard>

        <InfoCard icon={<Phone className="w-4 h-4" />} title="Contact">
          <a
            href="tel:+263242123456"
            className="text-sm text-white/80 hover:text-accent transition"
          >
            +263 242 123 456
          </a>
        </InfoCard>
      </div>
    </div>
  );
}

function InfoCard({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-card border border-white/[0.06] rounded-[12px] p-5">
      <div className="flex items-center gap-2 text-white/60 mb-2.5">
        <span className="text-accent">{icon}</span>
        <h3 className="text-xs uppercase tracking-wider font-semibold">{title}</h3>
      </div>
      {children}
    </div>
  );
}
