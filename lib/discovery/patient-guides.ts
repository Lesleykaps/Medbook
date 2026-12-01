type Guide = {
  title: string;
  intro: string;
  sections: { heading: string; body: string; link?: [string, string] }[];
  approved?: string;
};
export const patientGuides: Record<string, Guide> = {
  help: {
    title: "Booking help",
    intro:
      "Find answers before you choose a time or after you receive a reference.",
    sections: [
      {
        heading: "How do I book?",
        body: "Choose a doctor and service, review the fee and select an available time. Sign in or verify your email to finish.",
        link: ["/find-care", "Find a doctor"],
      },
      {
        heading: "Has the clinic confirmed my visit?",
        body: "Open My appointments and check the status beside your reference. An appointment awaiting practitioner review still needs a decision.",
        link: ["/appointments", "My appointments"],
      },
      {
        heading: "Can I change my visit?",
        body: "Open the appointment to see its change window. If a change is available, choose a new time or cancel the visit there. Contact the clinic for help after the window closes.",
      },
      {
        heading: "I need urgent care",
        body: "For a medical emergency, contact local emergency services or go to the nearest emergency department. Online booking and support messages are for routine appointments.",
      },
    ],
  },
  contact: {
    title: "Contact and support",
    intro: "Choose the team that can help with your question.",
    sections: [
      {
        heading: "A question about your appointment",
        body: "Use the practice contact details supplied by your clinic. Your appointment reference helps reception find the right entry.",
        link: ["/clinics", "Find your clinic"],
      },
      {
        heading: "Report a booking or website issue",
        body: "Sign in to send a report to the support team where support is enabled for your clinic. Keep medical details out of the report.",
        link: ["/account/support", "Open account support"],
      },
    ],
  },
  complaints: {
    title: "Raise a concern",
    intro:
      "You can raise a concern about a listing, a booking or the handling of personal information.",
    sections: [
      {
        heading: "Report an issue with MedBook",
        body: "Use your clinic account to submit a report and follow the response. For concerns about care or treatment, contact the practice directly.",
        link: ["/account/support", "Go to my reports"],
      },
      {
        heading: "Request a correction or a copy",
        body: "Send the request to the practice that holds the record. You can follow each practice’s response in your account.",
        link: ["/account/privacy", "Open privacy requests"],
      },
    ],
  },
  accessibility: {
    title: "Accessibility",
    intro:
      "You can search and book using a keyboard, touch controls or a screen reader.",
    sections: [
      {
        heading: "Navigate with a keyboard",
        body: "Use the skip link to reach the main content. Tab moves between controls. Enter opens links and submits buttons. Appointment status is also shown as text.",
      },
      {
        heading: "Get help completing a booking",
        body: "Ask your clinic’s reception team for an assisted booking. Report the page and the step that was difficult so the team can investigate.",
        link: ["/contact", "Contact and support"],
      },
    ],
  },
  privacy: {
    title: "Your privacy",
    intro:
      "Each practice has its own appointment diary and patient account records.",
    approved: "MEDBOOK_PRIVACY_NOTICE_URL",
    sections: [
      {
        heading: "What your clinic sees",
        body: "Your clinic uses your account, contact preferences and appointment details to organise visits. If you book at two clinics, switch clinics in your account to view the corresponding diary.",
      },
      {
        heading: "Your data requests",
        body: "Request access, a copy, a correction or deletion. Your clinic reviews the request and can explain any records it needs to keep.",
        link: ["/account/privacy", "Make a data request"],
      },
    ],
  },
  terms: {
    title: "Booking terms",
    intro:
      "Check the terms shown for the service you select before confirming.",
    approved: "MEDBOOK_TERMS_URL",
    sections: [
      {
        heading: "Fees and payments",
        body: "The booking screen shows the consultation fee, currency and available methods. Pay at clinic means the practice collects payment. Contact the practice about charges and refunds.",
      },
      {
        heading: "Changes and cancellations",
        body: "Your appointment records the terms shown for that visit. Open the appointment to see when you can move or cancel it.",
        link: ["/appointments", "View my appointments"],
      },
      {
        heading: "Using MedBook",
        body: "Use your own account. Keep your password and verification links private. Use the booking service for routine visits. The practice handles clinical care.",
      },
    ],
  },
  verification: {
    title: "How listings are verified",
    intro:
      "A published profile links a practitioner to a specific practice and service.",
    sections: [
      {
        heading: "What the directory checks",
        body: "Publishing a listing requires an eligible practice and practitioner. Expired or withdrawn credentials can remove an offering from the directory. Verification describes the listing checks and makes no claim about treatment outcomes.",
      },
      {
        heading: "How search works",
        body: "Use the available filters to compare location, fees and times. Opening a profile shows the offering you can book. Your clinic confirms the details of your care.",
        link: ["/find-care", "Compare doctors"],
      },
    ],
  },
};
export function approvedDocument(setting?: string) {
  const value = setting && process.env[setting];
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
