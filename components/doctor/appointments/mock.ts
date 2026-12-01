import type { AppointmentType, AppointmentStatus } from "@/lib/data";

export type DoctorAppt = {
  id: string;
  date: string; // yyyy-mm-dd
  time: string;
  patientName: string;
  patientPhone: string;
  patientEmail?: string;
  type: AppointmentType;
  reason: string;
  status: AppointmentStatus;
  amount: number;
};

const PATIENTS: { name: string; phone: string; email?: string }[] = [
  { name: "Rumbi Chikwanha", phone: "+263 772 145 388", email: "rumbi.c@example.test" },
  { name: "Farai Madzonga", phone: "+263 778 902 411", email: "farai.m@yahoo.com" },
  { name: "Tatenda Nyoni", phone: "+263 712 558 109" },
  { name: "Chipo Mureza", phone: "+263 772 661 240", email: "chipo.m@example.test" },
  { name: "Simba Katsande", phone: "+263 778 332 581" },
  { name: "Memory Banda", phone: "+263 772 110 904", email: "memory.b@hotmail.com" },
  { name: "Tinashe Moyo", phone: "+263 712 884 226", email: "tinashe@protonmail.com" },
  { name: "Nyasha Hove", phone: "+263 772 226 718" },
  { name: "Brian Ncube", phone: "+263 778 411 003", email: "bncube@example.test" },
  { name: "Vimbai Sibanda", phone: "+263 772 005 992" },
  { name: "Tapiwa Dzimati", phone: "+263 712 663 008", email: "tapiwa.d@example.test" },
  { name: "Ruvarashe Tafara", phone: "+263 778 449 220" },
];

const REASONS = [
  "Routine check-up",
  "Follow-up consultation",
  "Persistent headache",
  "Lab results review",
  "Hypertension management",
  "Prescription refill",
  "New patient visit",
  "Chronic care review",
  "Sore throat & cough",
  "Annual physical",
  "Diabetes follow-up",
  "Back pain assessment",
];

function pad(n: number) {
  return n < 10 ? `0${n}` : String(n);
}
function isoDate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function generateAppointments(): DoctorAppt[] {
  const out: DoctorAppt[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Upcoming (next 14 days)
  const upcomingTimes = [
    "9:00 AM",
    "9:30 AM",
    "10:00 AM",
    "11:30 AM",
    "2:00 PM",
    "3:30 PM",
    "4:00 PM",
  ];
  for (let i = 0; i < 9; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + (i % 14));
    const p = PATIENTS[i % PATIENTS.length]!;
    out.push({
      id: `up-${i}`,
      date: isoDate(d),
      time: upcomingTimes[i % upcomingTimes.length]!,
      patientName: p.name,
      patientPhone: p.phone,
      patientEmail: p.email,
      type: i % 3 === 0 ? "Online" : "In-person",
      reason: REASONS[i % REASONS.length]!,
      status: i % 4 === 0 ? "pending" : "confirmed",
      amount: 30 + (i % 4) * 5,
    });
  }

  // Past (previous 30 days, completed)
  for (let i = 0; i < 10; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() - (i + 1) * 2);
    const p = PATIENTS[(i + 4) % PATIENTS.length]!;
    out.push({
      id: `past-${i}`,
      date: isoDate(d),
      time: upcomingTimes[(i + 2) % upcomingTimes.length]!,
      patientName: p.name,
      patientPhone: p.phone,
      patientEmail: p.email,
      type: i % 2 === 0 ? "In-person" : "Online",
      reason: REASONS[(i + 3) % REASONS.length]!,
      status: "completed",
      amount: 30 + (i % 5) * 5,
    });
  }

  // Cancelled (mixed dates)
  for (let i = 0; i < 5; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + (i % 2 === 0 ? -3 - i : 5 + i));
    const p = PATIENTS[(i + 7) % PATIENTS.length]!;
    out.push({
      id: `can-${i}`,
      date: isoDate(d),
      time: upcomingTimes[(i + 1) % upcomingTimes.length]!,
      patientName: p.name,
      patientPhone: p.phone,
      patientEmail: p.email,
      type: i % 2 === 0 ? "In-person" : "Online",
      reason: REASONS[(i + 7) % REASONS.length]!,
      status: "cancelled",
      amount: 30 + (i % 3) * 10,
    });
  }

  return out;
}
