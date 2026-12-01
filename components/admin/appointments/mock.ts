import { buildAdminDoctors } from "../doctors/mock";
import type { AppointmentType, AppointmentStatus } from "@/lib/data";

export type PaymentMethod = "EcoCash" | "OneMoney" | "Cash";

export type AdminAppt = {
  id: string;
  date: string; // yyyy-mm-dd
  time: string;
  doctorId: string;
  doctorName: string;
  speciality: string;
  patientName: string;
  patientPhone: string;
  patientEmail?: string;
  type: AppointmentType;
  status: AppointmentStatus;
  amount: number;
  method: PaymentMethod;
  paid: boolean;
  reason: string;
};

const PATIENTS: { name: string; phone: string; email?: string }[] = [
  { name: "Rumbi Chikwanha", phone: "+263 772 145 388", email: "rumbi.c@example.test" },
  { name: "Farai Madzonga", phone: "+263 778 902 411", email: "farai.m@yahoo.com" },
  { name: "Tatenda Nyoni", phone: "+263 712 558 109" },
  { name: "Chipo Mureza", phone: "+263 772 661 240", email: "chipo.m@example.test" },
  { name: "Simba Katsande", phone: "+263 778 332 581" },
  { name: "Memory Banda", phone: "+263 772 110 904", email: "memory.b@hotmail.com" },
  { name: "Tinashe Moyo", phone: "+263 712 884 226" },
  { name: "Nyasha Hove", phone: "+263 772 226 718" },
  { name: "Brian Ncube", phone: "+263 778 411 003", email: "bncube@example.test" },
  { name: "Vimbai Sibanda", phone: "+263 772 005 992" },
  { name: "Tapiwa Dzimati", phone: "+263 712 663 008" },
  { name: "Ruvarashe Tafara", phone: "+263 778 449 220", email: "ruva@example.test" },
];

const REASONS = [
  "Routine check-up",
  "Follow-up consultation",
  "Persistent headache",
  "Lab results review",
  "Hypertension management",
  "Prescription refill",
  "New patient visit",
  "Sore throat & cough",
  "Annual physical",
  "Diabetes follow-up",
  "Back pain assessment",
  "Skin rash evaluation",
];

const METHODS: PaymentMethod[] = ["EcoCash", "OneMoney", "Cash"];
const TIMES = ["8:30 AM", "9:00 AM", "10:00 AM", "11:30 AM", "1:00 PM", "2:30 PM", "4:00 PM"];

function pad(n: number) { return n < 10 ? `0${n}` : String(n); }
function isoDate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function buildAdminAppointments(): AdminAppt[] {
  const docs = buildAdminDoctors().filter((d) => d.status === "active");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const out: AdminAppt[] = [];

  for (let i = 0; i < 38; i++) {
    const offset = ((i * 7) % 21) - 7; // -7..14 days
    const d = new Date(today);
    d.setDate(today.getDate() + offset);
    const doc = docs[i % docs.length]!;
    const pat = PATIENTS[(i * 5) % PATIENTS.length]!;
    const isPast = offset < 0;
    let status: AppointmentStatus;
    if (isPast) status = i % 7 === 0 ? "cancelled" : "completed";
    else if (i % 9 === 0) status = "cancelled";
    else if (i % 5 === 0) status = "pending";
    else status = "confirmed";
    const amount = 30 + (i % 6) * 5;
    const method = METHODS[i % METHODS.length]!;
    out.push({
      id: `MBZ-${String(4800 + i).padStart(5, "0")}`,
      date: isoDate(d),
      time: TIMES[i % TIMES.length]!,
      doctorId: doc.id,
      doctorName: doc.name,
      speciality: doc.speciality,
      patientName: pat.name,
      patientPhone: pat.phone,
      patientEmail: pat.email,
      type: i % 3 === 0 ? "Online" : "In-person",
      status,
      amount,
      method,
      paid: status !== "cancelled" && status !== "pending" ? true : i % 2 === 0,
      reason: REASONS[i % REASONS.length]!,
    });
  }
  return out;
}
