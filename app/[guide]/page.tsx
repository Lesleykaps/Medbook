import Link from "next/link";
import { notFound } from "next/navigation";
import { PatientFrame } from "@/components/booking/patient-frame";
import {
  patientGuides,
  approvedDocument,
} from "@/lib/discovery/patient-guides";
import { discoveryMetadata } from "@/lib/discovery/context";
import { sessionActor } from "@/lib/booking/session";

type Props = { params: Promise<{ guide: string }> };
async function getGuide(params: Props["params"]) {
  const { guide } = await params;
  if (!Object.hasOwn(patientGuides, guide)) notFound();
  return { path: "/" + guide, guide: patientGuides[guide] };
}
export async function generateMetadata({ params }: Props) {
  const { guide, path } = await getGuide(params);
  return discoveryMetadata(guide.title + " | MedBook", guide.intro, path, true);
}
export default async function Guide({ params }: Props) {
  const { guide } = await getGuide(params);
  const actor = await sessionActor();
  const document = approvedDocument(guide.approved);
  return (
    <PatientFrame
      actor={actor?.role === "patient" ? actor : null}
      section="Help"
    >
      <article className="portal-wrap">
        <header className="portal-heading">
          <h1>{guide.title}</h1>
          <p>{guide.intro}</p>
        </header>
        <div className="portal-columns">
          <div className="portal-card-stack">
            {guide.sections.map((part) => (
              <section key={part.heading} className="portal-panel">
                <h2>{part.heading}</h2>
                <p>{part.body}</p>
                {part.link && (
                  <Link className="portal-text" href={part.link[0]}>
                    {part.link[1]}
                  </Link>
                )}
              </section>
            ))}
            {document && (
              <a className="portal-text" href={document}>
                Read the full approved document
              </a>
            )}
          </div>
          <aside className="portal-side">
            <section>
              <h2>Patient information</h2>
              <nav
                aria-label="Patient information"
                className="portal-card-stack"
              >
                {Object.entries(patientGuides)
                  .filter(([, item]) => item !== guide)
                  .map(([key, item]) => (
                    <Link className="portal-text" key={key} href={"/" + key}>
                      {item.title}
                    </Link>
                  ))}
              </nav>
            </section>
          </aside>
        </div>
      </article>
    </PatientFrame>
  );
}
