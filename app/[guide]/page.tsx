import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";

const guides = {
  help: { title:"Booking help", intro:"How to use MedBook for independent practitioner appointments.", sections:[
    ["Find care","Search verified independent practitioners, compare services and consultation fees, then choose an available time."],
    ["Guest bookings","A guest receives a private one-time access link by email. If it expires or is lost, use your booking reference and email to request another link."],
    ["Changes","Open your appointment to see its current status and whether cancellation or rescheduling is still allowed under the recorded booking policy."],
  ], action:["/v2/marketplace","Find a practitioner"] },
  contact: { title:"Contact MedBook", intro:"Get help with an account or a booking issue.", sections:[
    ["Platform support","Signed-in patients and practitioners can send a support case. Avoid including medical details unless necessary for the issue."],
    ["Care questions","Contact your practitioner directly about clinical care, treatment or consultation charges."],
    ["Guest access","Use booking recovery if you need a new private link to manage a guest appointment."],
  ], action:["/v2/support","Open support"] },
  complaints: { title:"Raise a concern", intro:"Report a platform, listing or booking concern to the MedBook team.", sections:[
    ["Submit a case","Use the support form and select Complaint. The case and platform response appear in your account."],
    ["Clinical concerns","Contact the practitioner directly about care or treatment. MedBook support handles platform issues."],
  ], action:["/v2/support","Submit a complaint"] },
  accessibility: { title:"Accessibility", intro:"MedBook works with keyboard, touch and assistive technology.", sections:[
    ["Using forms","Fields have labels, required information and visible validation. Appointment and account statuses are shown in text."],
    ["Report a problem","Send the page address and the step that was difficult through MedBook support so the team can investigate."],
  ], action:["/v2/support","Report an accessibility issue"] },
  privacy: { title:"Your privacy", intro:"Your patient account works across independent practitioners on MedBook.", sections:[
    ["Appointment access","Your account shows your own appointments. Each practitioner can access bookings for their own workspace. Platform administration has scoped, audited access."],
    ["Private documents","Professional credentials and optional payment evidence are stored privately and only available to authorised reviewers after a clean security scan."],
    ["Requests","Contact MedBook support if you need help with access, correction or another personal data request."],
  ], action:["/v2/support","Contact support"], approved:"MEDBOOK_PRIVACY_NOTICE_URL" },
  terms: { title:"Booking terms", intro:"Review the service fee and booking policy before requesting an appointment.", sections:[
    ["Booking status","An appointment can be confirmed immediately or await practitioner review. Your appointment page shows its current status."],
    ["Fees","MedBook shows the practitioner’s consultation fee and currency. This booking flow does not collect patient payment."],
    ["Changes","Cancellation and rescheduling follow the policy recorded when the appointment was created. Check the appointment detail before making a change."],
  ], action:["/v2/marketplace","Explore services"], approved:"MEDBOOK_TERMS_URL" },
  verification: { title:"Practitioner verification", intro:"Published profiles belong to reviewed independent practitioners.", sections:[
    ["Review","A practitioner submits professional credentials and profile details for administrator review. Corrections or rejection keep the profile out of public discovery."],
    ["Publication","Approval alone does not publish a profile. The practitioner must enable publication and hold an active MedBook Pro entitlement."],
    ["Care","Verification describes platform checks; it does not guarantee clinical outcomes."],
  ], action:["/v2/marketplace","Browse practitioners"] },
} as const;

function approvedUrl(setting?: string) {
  if (!setting || !process.env[setting]) return null;
  try { const url = new URL(process.env[setting]); return url.protocol === "https:" && !url.username && !url.password ? url.href : null; }
  catch { return null; }
}
export async function generateMetadata({params}:{params:Promise<{guide:string}>}) {
  const {guide} = await params;
  const content = guides[guide as keyof typeof guides];
  return {title:content ? `${content.title} | MedBook` : "Page not found | MedBook",description:content?.intro};
}
export default async function Guide({params}:{params:Promise<{guide:string}>}) {
  const {guide} = await params;
  const content = guides[guide as keyof typeof guides];
  if (!content) notFound();
  const approved = "approved" in content ? approvedUrl(content.approved) : null;
  return <div className="v2-shell"><nav className="v2-nav" aria-label="MedBook"><Link href="/">MedBook</Link>
    <div className="v2-links"><Link href="/v2/marketplace">Find care</Link><Link href="/signin">Sign in</Link><Link href="/register">Create account</Link></div></nav>
    <main id="main-content" tabIndex={-1} className="v2-main"><AuthCard wide eyebrow="MedBook information" title={content.title} description={content.intro}>
      {content.sections.map(([heading,body])=><section key={heading}><h2>{heading}</h2><p>{body}</p></section>)}
      <p><Link href={content.action[0]}>{content.action[1]}</Link></p>
      {approved && <p><a href={approved}>Read the approved policy</a></p>}
    </AuthCard></main><nav aria-label="Information pages" className="v2-foot"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/accessibility">Accessibility</Link><Link href="/contact">Help</Link></nav></div>;
}
