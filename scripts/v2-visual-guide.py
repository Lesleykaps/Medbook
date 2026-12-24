"""Build an acceptance review guide using only current isolated-preview captures."""
from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "docs/design/v2-visual/assets"
OUTPUT = ROOT / "docs/design/MedBook_V2_Visual_Page_Guide.pdf"
W, H = landscape(A4)
GREEN = colors.HexColor("#135447")
PALE = colors.HexColor("#eaf5ec")
INK = colors.HexColor("#173d35")

# All images in this set were captured from the present isolated implementation.
PAGES = [
    ("Home", "/", "homepage"),
    ("Marketplace", "/v2/marketplace", "marketplace"),
    ("No marketplace matches", "/v2/marketplace?q=...", "marketplace-empty"),
    ("Public practitioner profile", "/v2/practitioners/:slug", "practitioner-profile"),
    ("MedBook Pro", "/pro", "pro-landing"),
    ("Patient registration", "/register", "patient-registration"),
    ("Practitioner registration", "/pro/signup", "practitioner-registration"),
    ("Sign in", "/signin", "signin"),
    ("Sign-in failure", "/signin", "signin-failure"),
    ("Password recovery", "/forgot-password", "password-recovery"),
    ("Email verification", "/verify-email", "email-verification"),
    ("Booking selection", "/v2/book/:slug", "guest-times"),
    ("Patient booking review", "/v2/book/:slug/review", "patient-review"),
    ("Pending appointment request", "/v2/patient/appointments/:reference", "booking-pending"),
    ("Practitioner request review", "/v2/pro/appointments/:reference", "practitioner-request"),
    ("Confirmed appointment", "/v2/pro/appointments/:reference", "booking-confirmed"),
    ("Patient confirmation", "/v2/patient/appointments/:reference", "patient-confirmed"),
    ("Guest recovery", "/v2/guest/recover", "guest-recovery"),
    ("Patient account", "/v2/account", "patient-account"),
    ("Patient dashboard", "/v2/patient", "patient-dashboard"),
    ("Patient appointment", "/v2/patient/appointments/:reference", "patient-appointment"),
    ("Patient settings", "/v2/patient/settings", "patient-settings"),
    ("Patient booking", "/v2/book/:slug", "patient-booking"),
    ("Patient support", "/v2/support", "patient-support"),
    ("Practitioner account", "/v2/account", "practitioner-account"),
    ("Practitioner onboarding", "/v2/onboarding", "practitioner-onboarding"),
    ("Private profile preview", "/v2/preview", "profile-preview"),
    ("Pending verification", "/v2/onboarding", "pending-verification"),
    ("Correction required", "/v2/onboarding", "corrections-verification"),
    ("Practitioner dashboard", "/v2/pro", "practitioner-dashboard"),
    ("Practitioner appointments", "/v2/pro/appointments", "practitioner-appointments"),
    ("Practitioner calendar", "/v2/pro/calendar", "practitioner-calendar"),
    ("Practitioner subscription", "/v2/pro/subscription", "practitioner-subscription"),
    ("Expired trial and outstanding invoice", "/v2/pro/subscription", "practitioner-expired"),
    ("Payment awaiting review", "/v2/pro/subscription", "practitioner-payment-submitted"),
    ("Active paid subscription", "/v2/pro/subscription", "practitioner-paid"),
    ("Approved and rejected payment history", "/v2/pro/subscription", "practitioner-payment-history"),
    ("Verified practitioner receipt", "/v2/pro/subscription/receipts/:id", "practitioner-receipt"),
    ("Practitioner settings", "/v2/pro/settings", "practitioner-settings"),
    ("Administrator overview", "/v2/admin", "administrator-overview"),
    ("Verification review", "/v2/admin/verification", "administrator-verification"),
    ("Practitioner management", "/v2/admin/practitioners", "administrator-practitioners"),
    ("Patient management", "/v2/admin/patients", "administrator-patients"),
    ("Appointment operations", "/v2/admin/appointments", "administrator-appointments"),
    ("Subscription finance", "/v2/admin/billing", "administrator-billing"),
    ("Rejected finance decisions", "/v2/admin/billing", "administrator-payments-rejected"),
    ("Verified finance receipts", "/v2/admin/billing", "administrator-receipts"),
    ("Patient denied administrator access", "/v2/admin -> /v2/account", "restricted-admin"),
    ("Marketplace controls", "/v2/admin/marketplace", "administrator-marketplace"),
    ("Support queue", "/v2/admin/support", "administrator-support"),
    ("Security audit", "/v2/admin/audit", "administrator-audit"),
]

CURRENT_MOBILE = {"homepage", "marketplace", "patient-dashboard", "patient-appointment", "patient-settings", "practitioner-dashboard", "practitioner-onboarding", "practitioner-subscription", "profile-preview", "administrator-overview", "administrator-verification", "administrator-practitioners", "administrator-patients", "administrator-billing"}

def fit(pdf, file, x, y, max_width, max_height):
    with Image.open(file) as image:
        width, height = image.size
    ratio = min(max_width / width, max_height / height)
    pdf.drawImage(ImageReader(str(file)), x, y, width=width * ratio, height=height * ratio)

OUTPUT.parent.mkdir(parents=True, exist_ok=True)
for _, _, name in PAGES:
    if not (ASSETS / f"{name}-desktop.jpg").is_file():
        raise FileNotFoundError(name)

pdf = canvas.Canvas(str(OUTPUT), pagesize=(W, H), pageCompression=1)
pdf.setTitle("MedBook V2 Visual Page Guide - Acceptance Review")
pdf.setAuthor("MedBook V2 implementation")
pdf.setFillColor(PALE)
pdf.rect(0, H - 215, W, 215, fill=1, stroke=0)
pdf.setFillColor(GREEN)
pdf.setFont("Helvetica-Bold", 34)
pdf.drawString(44, H - 85, "MedBook V2")
pdf.setFont("Helvetica", 23)
pdf.drawString(44, H - 125, "Visual Page Guide")
pdf.setFillColor(INK)
pdf.setFont("Helvetica", 12)
pdf.drawString(44, H - 166, "Acceptance review | 14-15 December 2026 | Isolated fictional data")
pdf.drawString(44, H - 270, f"{len(PAGES)} current screens and states; desktop and selected 390 px mobile views.")
pdf.drawString(44, H - 300, "Earlier captures and blank lower-page panels are excluded.")
pdf.drawString(44, H - 330, "Product acceptance and production operations remain in IMPLEMENTATION_STATUS.md.")
pdf.drawString(44, H - 360, "No founder sign-off or production readiness is asserted here.")
pdf.showPage()

for number, (title, route, name) in enumerate(PAGES, 1):
    desktop = ASSETS / f"{name}-desktop.jpg"
    mobile = ASSETS / f"{name}-mobile.jpg"
    pdf.setFillColor(PALE)
    pdf.rect(0, H - 80, W, 80, fill=1, stroke=0)
    pdf.setFillColor(GREEN)
    pdf.setFont("Helvetica-Bold", 19)
    pdf.drawString(36, H - 36, title)
    pdf.setFont("Helvetica", 10)
    pdf.drawString(36, H - 56, route)
    if name in CURRENT_MOBILE and mobile.is_file():
        fit(pdf, desktop, 36, 58, 560, H - 158)
        fit(pdf, mobile, 624, 58, 176, H - 158)
        pdf.setFont("Helvetica", 8)
        pdf.drawString(624, 42, "390 px mobile viewport")
    else:
        fit(pdf, desktop, 36, 58, W - 72, H - 158)
    pdf.setFont("Helvetica", 8)
    pdf.drawString(36, 42, "Current isolated preview")
    pdf.drawRightString(W - 36, 25, f"{number} / {len(PAGES)}")
    pdf.showPage()

pdf.save()
print(OUTPUT)
