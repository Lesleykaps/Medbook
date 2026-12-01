"""Build the clinic's blank, fillable Stage 3D worksheet. Run from the repository root."""
from pathlib import Path
from textwrap import wrap
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[3]
DEST = ROOT / "output" / "pdf" / "clinic-release-rehearsal.pdf"
DEST.parent.mkdir(parents=True, exist_ok=True)
pdf = canvas.Canvas(str(DEST), pagesize=A4)
pdf.setTitle("MedBook | Clinic release rehearsal")
pdf.setAuthor("MedBook")
W, H = A4
LEFT, RIGHT = 50, W - 50
INK, MUTED, TEAL, LINE, PALE = map(HexColor, ["#123638", "#43595D", "#08665F", "#C6D6D3", "#EAF4F1"])

def text(x, y, value, size=10, bold=False, color=INK):
    pdf.setFillColor(color)
    pdf.setFont("Helvetica-Bold" if bold else "Helvetica", size)
    pdf.drawString(x, H - y, value)

def para(x, y, value, width=89, size=10.5, gap=15):
    for line in wrap(value, width=width, break_long_words=False):
        text(x, y, line, size)
        y += gap
    return y

def header(number, title, intro):
    pdf.setFillColor(TEAL)
    pdf.rect(LEFT, H-43, 32, 3, fill=1, stroke=0)
    text(LEFT, 66, "MedBook", 16, True, TEAL)
    text(LEFT+91, 65, "Clinic release rehearsal", 11, color=MUTED)
    text(LEFT, 108, title, 27, True)
    para(LEFT, 135, intro, 90, 11)
    pdf.setStrokeColor(LINE)
    pdf.line(LEFT, 46, RIGHT, 46)
    text(LEFT, H-29, "MedBook  /  Fictional bookings only", 9, color=MUTED)
    text(RIGHT-38, H-29, f"{number} of 3", 9, color=MUTED)

def section(y, title):
    text(LEFT, y, title, 15, True, TEAL)

def field(name, label, x, y, w, height=23, multi=False):
    text(x, y, label, 9, True, MUTED)
    pdf.acroForm.textfield(
        name=name, tooltip=label, x=x, y=H-y-height-5, width=w, height=height,
        fontName="Helvetica", fontSize=10, textColor=INK, borderWidth=0.7,
        borderColor=LINE, fillColor=white, forceBorder=True, maxlen=450 if multi else 60,
        fieldFlags="multiline" if multi else "",
    )

def prompt(code, title, y, body):
    text(LEFT, y, code, 10, True, TEAL)
    text(LEFT+32, y, title, 11, True)
    para(LEFT+32, y+16, body, 86, 10.4, 14)

header(1, "Facilitator script", "Use the isolated fictional MedBook rehearsal. Give each participant their task and their own test sign-in. Read the task aloud if requested.")
section(198, "Before the first task")
para(LEFT, 220, "Use an approved test device and rehearsal address. On a phone, localhost refers to the phone itself. Hand out only the test account for that role. Keep passwords and authenticator or recovery codes off this sheet.")
para(LEFT, 277, "Invite five representative patients and three practice staff across reception, practitioner and ownership, plus an authorized verification reviewer. Explain the observation and obtain consent. Record a participant code only.")
section(355, "Task prompts")
prompt("P1", "Patient discovery and booking", 382, "Find a practitioner for the specified service, compare the fee and next available time, then book a pay-at-clinic visit. Show where you would check the time, fee and confirmation.")
prompt("P2", "Patient changes", 445, "Move that visit to another available time. Find the revised booking and its original fee. On a separate test visit, find the cancellation rules and cancel.")
prompt("R1", "Reception", 508, "Enter a fictional phone booking, move it and record arrival. Share the reference with the practitioner. After their review, mark the visit complete and check the diary.")
prompt("D1", "Practitioner", 570, "Find that reference on your diary and check its branch, time and arrival state. Tell reception when the visit is over. Close one unused future date and check the bookable times.")
prompt("O1", "Practice owner", 633, "Find the same reference on the branch calendar. Open a fictional subscription invoice and its receipt. Show who handles a diary or payment discrepancy.")
prompt("V1", "Verification reviewer", 696, "Claim the fictional credential case, inspect its registry extract and record a decision. Show the decision in the case history and tell the observer who handles clinic follow-up.")
pdf.showPage()

header(2, "Observation record", "Use one copy per participant. Let them try unaided. If they ask for help, note where they got stuck before giving a neutral hint.")
field("participant", "Participant code", LEFT, 198, 140)
field("role", "Role", LEFT+156, 198, 143)
field("date", "Session date", LEFT+315, 198, 180)
field("device", "Device, browser and screen reader if used", LEFT, 249, 292)
field("observer", "Observer / practice code", LEFT+308, 249, 187)
section(331, "Task results")
para(LEFT, 353, "Record U for completed unaided, A for assisted, B for blocked, or S for skipped. Time each attempted task in seconds. Use a fictional reference for checking agreement across roles.")
cols=[(LEFT,60,"Task"),(LEFT+70,75,"Result"),(LEFT+155,93,"Seconds"),(LEFT+258,237,"Fictional reference / issue ID")]
for n,y in enumerate([406,454,502],1):
    for i,(x,w,title) in enumerate(cols):
        field(f"task{n}_{i}",title,x,y,w)
field("barrier", "What happened? Record the observed action and its consequence.", LEFT, 574, 495, 56, True)
field("retest", "Issue owner, severity and retest result", LEFT, 659, 495, 49, True)
para(LEFT, 750, "For each task, divide U by U + A + B and report the counts. Also report skipped tasks. Review any task below 80% unaided and retest every critical blocker.", 95, 9.8, 14)
pdf.showPage()

header(3, "Clinic handover", "Complete this page after the exercise. Record an owner and evidence reference for each item. The product owner records staging approval and production approval separately.")
field("clinic", "Practice / branch", LEFT, 188, 260)
field("lead", "Session lead and date", LEFT+276, 188, 219)
section(264, "Operating decisions")
items=[
    ("Diary and downtime", "Named primary diary, collision handling, continuity for existing visits and paper reconciliation."),
    ("Patient support and privacy", "Approved contact, coverage hours, escalation, retention decisions and incident owner."),
    ("Practitioner verification", "Regulator and evidence procedure, file scanning, suspension follow-up and renewal owner."),
    ("Payments and reminders", "Approved pay-at-clinic policy, receipt owner, notification consent and delivery exceptions."),
    ("Recovery and access", "Approved backup destination and schedule, recovery targets, access removal and restore owner."),
    ("Device and independent review", "Physical phone, screen reader and security reviewer results with issues and retest references."),
]
for i,(label,detail) in enumerate(items):
    y=292+i*53
    text(LEFT,y,label,10.5,True)
    text(LEFT,y+14,detail,8.2,color=MUTED)
    pdf.acroForm.textfield(name=f"owner_evidence_{i}",tooltip=label+" - owner and evidence reference",x=LEFT,y=H-y-36,width=495,height=17,fontName="Helvetica",fontSize=9,textColor=INK,borderWidth=0.7,borderColor=LINE,fillColor=white,forceBorder=True)
section(631, "Rehearsal decision")
field("decision", "Record HOLD or RECOMMEND STAGING REVIEW", LEFT, 653, 235)
field("conditions", "Outstanding issue IDs / due date", LEFT+250, 653, 245)
field("signer", "Clinic lead, name and date", LEFT, 704, 235)
field("reviewer", "Privacy / operations reviewer, name and date", LEFT+250, 704, 245)
para(LEFT, 764, "Use HOLD for unresolved critical issues. Keep the completed record in the clinic-approved location.", 100, 9.2, 13)
pdf.showPage()
pdf.save()
