"""Build the V2 visual page guide from fictional local-preview captures."""

from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "docs/design/v2-visual/assets"
BEFORE = ROOT / "docs/design/v2-visual/before"
OUTPUT = ROOT / "output/pdf/MedBook_V2_Visual_Page_Guide.pdf"
GREEN = colors.HexColor("#135447")
PALE = colors.HexColor("#eaf5ec")
INK = colors.HexColor("#173d35")
MUTED = colors.HexColor("#47665c")
W, H = landscape(A4)

# Route, purpose, local acceptance state, screenshot basename.
PAGES = [
    ("Home", "/", "Find independent care and start a practitioner search.", "Implemented; desktop and mobile inspected.", "home"),
    ("Marketplace", "/v2/marketplace", "Filter approved, published and entitled practitioners.", "Implemented; public eligibility tested.", "marketplace"),
    ("Public practitioner profile", "/v2/practitioners/:slug", "Compare a verified practitioner's services, fee and booking policy.", "Implemented; fictional approved listing shown.", "practitioner-profile"),
    ("MedBook Pro landing and pricing", "/pro", "Explain actual workspace capabilities, the single plan and one-time trial.", "Refined landing page; real payment instructions remain operational.", "pro-landing"),
    ("Patient registration", "/register", "Create a patient account independently of a booking.", "Implemented; positive and negative auth tests passed.", "patient-registration"),
    ("Practitioner registration", "/pro/signup", "Create an independent practitioner identity and workspace.", "Implemented; onboarding journey tested.", "practitioner-registration"),
    ("Sign in", "/signin", "Open a verified patient, practitioner or administrator account.", "Implemented; session and role tests passed.", "signin"),
    ("Password recovery", "/forgot-password", "Request a short-lived account recovery link.", "Implemented locally; live sender verification pending.", "password-recovery"),
    ("Email verification", "/verify-email", "Verify an address or request another link.", "Implemented locally; live sender verification pending.", "email-verification"),
    ("Guest time selection", "/v2/book/:slug", "Select a service, date and available time in Harare time.", "Implemented; revalidation and concurrency tested.", "guest-times"),
    ("Guest booking review", "/v2/book/:slug/review", "Review the fee and policy, then choose guest or account booking.", "Implemented; no booking submitted for this screenshot.", "guest-review"),
    ("Guest recovery", "/v2/guest/recover", "Request a fresh scoped access link using reference and email.", "Implemented; expiry, replay and outage tests passed.", "guest-recovery"),
    ("Patient account", "/v2/account", "Enter the cross-practitioner patient workspace.", "Implemented; fictional patient account shown.", "patient-account"),
    ("Patient dashboard", "/v2/patient", "View upcoming, pending and past appointments.", "Implemented; isolated fixture counts shown.", "patient-dashboard"),
    ("Patient appointment", "/v2/patient/appointments/:reference", "View status, fee, history and permitted changes.", "Implemented; role isolation and lifecycle tested.", "patient-appointment"),
    ("Patient settings", "/v2/patient/settings", "Control appointment email updates and account access.", "Implemented; desktop and mobile inspected.", "patient-settings"),
    ("Patient booking", "/v2/book/:slug", "Choose a service and time while signed in.", "Implemented; patient booking journey tested.", "patient-booking"),
    ("Patient support", "/v2/support", "Open a platform support or complaint case.", "Implemented; private case access is scoped.", "patient-support"),
    ("Practitioner account", "/v2/account", "Enter the independent MedBook Pro workspace.", "Implemented; fictional approved account shown.", "practitioner-account"),
    ("Practitioner onboarding", "/v2/onboarding", "Manage profile, services, availability, evidence and verification.", "Implemented; resumable journey tested.", "practitioner-onboarding"),
    ("Private profile preview", "/v2/preview", "Review the proposed public listing before publication.", "Implemented; private preview shown.", "profile-preview"),
    ("Pending verification", "/v2/onboarding", "Track an application submitted for administrator review.", "Implemented; pending fictional account shown.", "pending-verification"),
    ("Corrections requested", "/v2/onboarding", "Read reviewer feedback and prepare a resubmission.", "Implemented; fictional correction request shown.", "corrections-verification"),
    ("Practitioner dashboard", "/v2/pro", "Manage requests, listing and subscription status.", "Implemented; desktop and mobile inspected.", "practitioner-dashboard"),
    ("Practitioner appointments", "/v2/pro/appointments", "Review and act on owned appointment requests.", "Implemented; owner protections tested.", "practitioner-appointments"),
    ("Practitioner calendar", "/v2/pro/calendar", "Review appointments by date.", "Implemented; desktop and mobile inspected.", "practitioner-calendar"),
    ("Practitioner subscription", "/v2/pro/subscription", "Track trial, invoices, payment evidence and receipts.", "Implemented locally; live payment setup pending.", "practitioner-subscription"),
    ("Practitioner notifications", "/v2/pro/settings", "Choose booking notification preferences.", "Implemented; desktop inspected.", "practitioner-settings"),
    ("Administrator MFA", "/v2/admin/challenge", "Require a fresh authenticator code before privileged access.", "Implemented; no code or secret shown.", "administrator-mfa"),
    ("Platform overview", "/v2/admin", "Review scoped live operational counts and finance totals.", "Implemented; counts are fictional isolated fixtures.", "administrator-overview"),
    ("Verification review", "/v2/admin/verification", "Review clean evidence and approve, reject or request corrections.", "Implemented; MFA and grant boundaries tested.", "administrator-verification"),
    ("Practitioner management", "/v2/admin/practitioners", "Inspect and restrict practitioner accounts and publication.", "Implemented; scoped controls tested.", "administrator-practitioners"),
    ("Patient management", "/v2/admin/patients", "Inspect patient accounts without private appointment detail.", "Implemented; scoped directory tested.", "administrator-patients"),
    ("Appointment operations", "/v2/admin/appointments", "Inspect aggregate platform appointment activity.", "Implemented; administrator scope tested.", "administrator-appointments"),
    ("Subscription finance", "/v2/admin/billing", "Review invoices, quarantined proof and verified payment decisions.", "Implemented locally; real payment verification pending.", "administrator-billing"),
    ("Marketplace controls", "/v2/admin/marketplace", "Manage categories and credential requirements.", "Implemented; permission checks tested.", "administrator-marketplace"),
    ("Support queue", "/v2/admin/support", "Handle platform support and complaints.", "Implemented; scoped case workflow tested.", "administrator-support"),
    ("Security and audit", "/v2/admin/audit", "Review privileged activity and account events.", "Implemented; audit records tested.", "administrator-audit"),
]

def fit_text(pdf, value, x, y, width, size=10, leading=13, color=INK):
    pdf.setFillColor(color)
    pdf.setFont("Helvetica", size)
    words = value.split()
    line = ""
    for word in words:
        candidate = (line + " " + word).strip()
        if stringWidth(candidate, "Helvetica", size) > width and line:
            pdf.drawString(x, y, line)
            y -= leading
            line = word
        else:
            line = candidate
    if line:
        pdf.drawString(x, y, line)
        y -= leading
    return y

def image_fit(pdf, file, x, y, max_w, max_h):
    with Image.open(file) as image:
        iw, ih = image.size
    scale = min(max_w / iw, max_h / ih)
    width, height = iw * scale, ih * scale
    pdf.setStrokeColor(colors.HexColor("#dce7df"))
    pdf.roundRect(x - 2, y - 2, width + 4, height + 4, 6, fill=0, stroke=1)
    pdf.drawImage(ImageReader(str(file)), x, y, width=width, height=height)
    return width, height

OUTPUT.parent.mkdir(parents=True, exist_ok=True)
for _, _, _, _, name in PAGES:
    if not (ASSETS / f"{name}-desktop.jpg").is_file():
        raise FileNotFoundError(f"Missing screenshot: {name}")

pdf = canvas.Canvas(str(OUTPUT), pagesize=(W, H), pageCompression=1)
pdf.setTitle("MedBook V2 Visual Page Guide")
pdf.setAuthor("MedBook V2 implementation")

pdf.setFillColor(PALE)
pdf.rect(0, H - 220, W, 220, fill=1, stroke=0)
pdf.setFillColor(GREEN)
pdf.setFont("Helvetica-Bold", 34)
pdf.drawString(46, H - 95, "MedBook V2")
pdf.setFont("Helvetica", 23)
pdf.drawString(46, H - 134, "Visual Page Guide")
pdf.setFont("Helvetica", 12)
pdf.setFillColor(INK)
pdf.drawString(46, H - 177, "Actual local-preview screens | 14 December 2026 | Isolated fictional data")
y = H - 265
for paragraph in [
    "INTERIM VISUAL REFERENCE: This is not the final release candidate acceptance guide. Captures come from the isolated development preview. Some screens still show an earlier implementation commit and must be recaptured after the remaining refinement work. Desktop and mobile images show the initial viewport; selected tablet and lower-page images follow.",
    "The guide is visual acceptance evidence, not proof of live email delivery, current production backup, real payment receipt, malware scanning deployment or production readiness. Those operational requirements remain tracked in IMPLEMENTATION_STATUS.md.",
    "No passwords, recovery tokens, MFA codes or credential document contents are shown. Fictional names, appointment references and statistics belong only to the local test database. Before and after examples show real local renders, not mockups.",
]:
    y = fit_text(pdf, paragraph, 46, y, W - 92, 12, 18)
    y -= 17
pdf.setFont("Helvetica-Bold", 11)
pdf.setFillColor(GREEN)
pdf.drawString(46, 46, f"{len(PAGES)} retained screens and states • {len(list(ASSETS.glob('*.jpg')))} source captures")
pdf.showPage()

for index, (title, route, purpose, status, name) in enumerate(PAGES, start=1):
    pdf.setFillColor(PALE)
    pdf.rect(0, H - 92, W, 92, fill=1, stroke=0)
    pdf.setFillColor(GREEN)
    pdf.setFont("Helvetica-Bold", 20)
    pdf.drawString(40, H - 40, title)
    pdf.setFont("Helvetica", 10)
    pdf.drawString(40, H - 61, route)
    y = H - 112
    y = fit_text(pdf, "Purpose: " + purpose, 40, y, W - 80, 10, 14)
    refreshed = {"home", "marketplace", "practitioner-profile", "pro-landing", "patient-dashboard", "practitioner-dashboard", "practitioner-calendar", "profile-preview", "practitioner-onboarding"}
    capture_status = "Local capture from 14 December; current state must be rechecked." if name in refreshed else "Earlier local capture; current state must be recaptured."
    y = fit_text(pdf, "Status: " + status + " " + capture_status, 40, y - 1, W - 80, 10, 14, MUTED)
    desktop = ASSETS / f"{name}-desktop.jpg"
    mobile = ASSETS / f"{name}-mobile.jpg"
    top = y - 8
    if mobile.is_file():
        image_fit(pdf, desktop, 40, 62, 565, top - 62)
        image_fit(pdf, mobile, 624, 62, 174, top - 62)
        pdf.setFont("Helvetica", 8)
        pdf.setFillColor(MUTED)
        pdf.drawString(40, 48, "Desktop viewport")
        pdf.drawString(624, 48, "390 px mobile viewport")
    else:
        image_fit(pdf, desktop, 40, 62, W - 80, top - 62)
        pdf.setFont("Helvetica", 8)
        pdf.setFillColor(MUTED)
        pdf.drawString(40, 48, "Desktop viewport")
    pdf.setFont("Helvetica", 8)
    pdf.drawRightString(W - 40, 29, f"{index} / {len(PAGES)}")
    pdf.showPage()

for title, name in [("Homepage", "home"), ("Marketplace", "marketplace"), ("Public profile", "practitioner-profile"),
                    ("Patient dashboard", "patient-dashboard"), ("Pro dashboard", "practitioner-dashboard"),
                    ("Pro calendar", "practitioner-calendar")]:
    pdf.setFillColor(PALE)
    pdf.rect(0, H-72, W, 72, fill=1, stroke=0)
    pdf.setFillColor(GREEN)
    pdf.setFont("Helvetica-Bold", 18)
    pdf.drawString(40, H-43, title + " | before and after")
    image_fit(pdf, BEFORE / f"{name}-desktop.jpg", 40, 76, 365, H-175)
    image_fit(pdf, ASSETS / f"{name}-desktop.jpg", 435, 76, 365, H-175)
    pdf.setFont("Helvetica", 9)
    pdf.setFillColor(MUTED)
    pdf.drawString(40, 50, "Before | previous local preview")
    pdf.drawString(435, 50, "After | refined local preview")
    pdf.showPage()

for title, name in [("Homepage tablet", "home"), ("MedBook Pro tablet", "pro-landing")]:
    pdf.setFillColor(PALE)
    pdf.rect(0, H-72, W, 72, fill=1, stroke=0)
    pdf.setFillColor(GREEN)
    pdf.setFont("Helvetica-Bold", 18)
    pdf.drawString(40, H-43, title)
    image_fit(pdf, ASSETS / f"{name}-tablet.jpg", 40, 65, W-80, H-165)
    pdf.setFont("Helvetica", 9)
    pdf.drawString(40, 45, "768 px tablet viewport | isolated local preview")
    pdf.showPage()

for title, name in [("Homepage discovery and footer", "home"), ("MedBook Pro features and pricing", "pro-landing"),
                    ("Practitioner onboarding sections", "practitioner-onboarding")]:
    pdf.setFillColor(PALE)
    pdf.rect(0, H-72, W, 72, fill=1, stroke=0)
    pdf.setFillColor(GREEN)
    pdf.setFont("Helvetica-Bold", 18)
    pdf.drawString(40, H-43, title)
    image_fit(pdf, ASSETS / f"{name}-lower-desktop.jpg", 40, 65, W-80, H-165)
    pdf.setFont("Helvetica", 9)
    pdf.drawString(40, 45, "Below initial viewport | isolated local preview")
    pdf.showPage()

pdf.save()
print(OUTPUT)
