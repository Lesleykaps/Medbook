import {
  GraduationCap,
  Briefcase,
  Languages,
  Stethoscope,
  Video,
  CheckCircle2,
} from "lucide-react";
import type { Doctor } from "@/lib/data";

const specialisationsBySpec: Record<string, string[]> = {
  "general-practice": [
    "Preventive care & health screenings",
    "Chronic disease management",
    "Acute illness & minor procedures",
    "Vaccinations & travel medicine",
  ],
  dentistry: [
    "Cosmetic & restorative dentistry",
    "Root canal treatment",
    "Teeth whitening & veneers",
    "Children's dentistry",
  ],
  gynaecology: [
    "Antenatal & postnatal care",
    "Family planning & contraception",
    "Cervical & breast screening",
    "Minimally-invasive surgery",
  ],
  paediatrics: [
    "Newborn & infant care",
    "Childhood vaccinations",
    "Growth & development",
    "Asthma & allergy management",
  ],
  ophthalmology: [
    "Cataract & refractive surgery",
    "Glaucoma management",
    "Diabetic eye care",
    "Paediatric ophthalmology",
  ],
  dermatology: [
    "Acne & rosacea treatment",
    "Eczema & psoriasis",
    "Skin cancer screening",
    "Cosmetic dermatology",
  ],
  cardiology: [
    "Hypertension & heart failure",
    "ECG & echocardiography",
    "Preventive cardiology",
    "Coronary intervention",
  ],
  orthopaedics: [
    "Sports injuries",
    "Joint replacement",
    "Trauma & fracture care",
    "Spine & back pain",
  ],
};

export function AboutTab({ doctor }: { doctor: Doctor }) {
  const specialisations =
    specialisationsBySpec[doctor.specialityId] ?? specialisationsBySpec["general-practice"];

  const yearsExperience = 7 + ((doctor.id.charCodeAt(1) || 0) % 12);
  const gradYear = new Date().getFullYear() - yearsExperience - 6;

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6">
      <div className="space-y-6">
        {/* Bio */}
        <Section title="About">
          <p className="text-sm leading-relaxed text-white/75">{doctor.bio}</p>
          <p className="mt-3 text-sm leading-relaxed text-white/60">
            {doctor.name.replace(/^Dr\.?\s+/, "")} is a {doctor.speciality.toLowerCase()}{" "}
            based at {doctor.location} in {doctor.city}, with{" "}
            {yearsExperience}+ years of clinical experience. They are
            committed to compassionate, evidence-based medicine and a
            patient-first approach.
          </p>
        </Section>

        {/* Specialisations */}
        <Section title="Specialisations">
          <ul className="grid sm:grid-cols-2 gap-2.5">
            {specialisations.map((s) => (
              <li
                key={s}
                className="flex items-start gap-2.5 text-sm text-white/75"
              >
                <CheckCircle2 className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                {s}
              </li>
            ))}
          </ul>
        </Section>

        {/* Education */}
        <Section title="Education">
          <ul className="space-y-3">
            <TimelineItem
              icon={<GraduationCap className="w-4 h-4" />}
              title={doctor.qualifications.split(",")[0]?.trim() ?? "MBChB"}
              meta="University of Zimbabwe"
              right={`${gradYear}`}
            />
            {doctor.qualifications.includes(",") && (
              <TimelineItem
                icon={<GraduationCap className="w-4 h-4" />}
                title={doctor.qualifications.split(",").slice(1).join(",").trim()}
                meta="Royal College / College of Medicine of South Africa"
                right={`${gradYear + 5}`}
              />
            )}
          </ul>
        </Section>

        {/* Experience */}
        <Section title="Experience">
          <ul className="space-y-3">
            <TimelineItem
              icon={<Briefcase className="w-4 h-4" />}
              title={`${doctor.speciality}, ${doctor.location}`}
              meta={doctor.city}
              right={`${new Date().getFullYear() - 4} – Present`}
            />
            <TimelineItem
              icon={<Briefcase className="w-4 h-4" />}
              title="Senior Medical Officer"
              meta="Parirenyatwa Group of Hospitals"
              right={`${gradYear + 6} – ${new Date().getFullYear() - 4}`}
            />
          </ul>
        </Section>
      </div>

      {/* Sidebar */}
      <aside className="space-y-4">
        <SidebarCard
          icon={<Languages className="w-4 h-4" />}
          title="Languages"
        >
          <div className="flex flex-wrap gap-2">
            {doctor.languages.map((l) => (
              <span
                key={l}
                className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-input border border-white/[0.06] text-white/80"
              >
                {l}
              </span>
            ))}
          </div>
        </SidebarCard>

        <SidebarCard
          icon={<Stethoscope className="w-4 h-4" />}
          title="Consultation types"
        >
          <ul className="space-y-2">
            {doctor.types.map((t) => (
              <li
                key={t}
                className="flex items-center gap-2 text-sm text-white/80"
              >
                {t === "Online" ? (
                  <Video className="w-4 h-4 text-accent" />
                ) : (
                  <Stethoscope className="w-4 h-4 text-accent" />
                )}
                {t}
              </li>
            ))}
          </ul>
        </SidebarCard>

        <SidebarCard title="Quick facts">
          <dl className="text-sm space-y-2">
            <Row k="Experience" v={`${yearsExperience}+ years`} />
            <Row k="Patients seen" v={`${doctor.reviews * 8}+`} />
            <Row k="Verified" v="Yes" />
            <Row k="Gender" v={doctor.gender === "female" ? "Female" : "Male"} />
          </dl>
        </SidebarCard>
      </aside>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-card border border-white/[0.06] rounded-[12px] p-6">
      <h2 className="font-display font-semibold text-base mb-3">{title}</h2>
      {children}
    </div>
  );
}

function SidebarCard({
  icon,
  title,
  children,
}: {
  icon?: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-card border border-white/[0.06] rounded-[12px] p-5">
      <div className="flex items-center gap-2 text-white/60 mb-3">
        {icon}
        <h3 className="text-xs uppercase tracking-wider font-semibold">{title}</h3>
      </div>
      {children}
    </div>
  );
}

function TimelineItem({
  icon,
  title,
  meta,
  right,
}: {
  icon: React.ReactNode;
  title: string;
  meta: string;
  right: string;
}) {
  return (
    <li className="flex items-start gap-3">
      <div className="grid place-items-center w-9 h-9 rounded-lg bg-input border border-white/[0.06] text-accent shrink-0">
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-white">{title}</p>
        <p className="text-xs text-white/50 mt-0.5">{meta}</p>
      </div>
      <span className="text-xs text-white/40 whitespace-nowrap pt-1">{right}</span>
    </li>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-white/50">{k}</dt>
      <dd className="text-white/90 font-medium">{v}</dd>
    </div>
  );
}
