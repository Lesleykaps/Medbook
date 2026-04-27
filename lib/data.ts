// Single source of truth for MedBook Zimbabwe mock data.
// All pages should import from "@/lib/data".

// ---------- Types ----------

export type Availability = "today" | "tomorrow" | "this-week";
export type AppointmentType = "In-person" | "Online";
export type AppointmentStatus = "confirmed" | "pending" | "cancelled" | "completed";
export type Gender = "male" | "female";

export interface Fee {
  min: number;
  max: number;
  currency: "USD";
}

export interface Doctor {
  id: string;
  slug: string;
  name: string;
  speciality: string;
  specialityId: string;
  qualifications: string;
  location: string;
  city: string;
  rating: number;
  reviews: number;
  fee: Fee;
  available: Availability;
  avatar: string; // initials e.g. "TM"
  gender: Gender;
  languages: string[];
  types: AppointmentType[];
  bio: string;
}

export interface Speciality {
  id: string;
  name: string;
  icon: string; // emoji
  count: number;
}

export interface Appointment {
  id: string;
  doctorId: string;
  date: string; // ISO yyyy-mm-dd
  time: string; // e.g. "9:00 AM"
  patientName: string;
  type: AppointmentType;
  status: AppointmentStatus;
  amount: number;
  currency: "USD";
}

// ---------- Helpers ----------

const initials = (full: string) =>
  full
    .replace(/^Dr\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0]!.toUpperCase())
    .slice(0, 2)
    .join("");

// ---------- Specialities ----------

export const specialities: Speciality[] = [
  { id: "general-practice", name: "General Practice", icon: "🩺", count: 48 },
  { id: "dentistry", name: "Dentistry", icon: "🦷", count: 24 },
  { id: "gynaecology", name: "Gynaecology", icon: "🌸", count: 18 },
  { id: "paediatrics", name: "Paediatrics", icon: "👶", count: 22 },
  { id: "ophthalmology", name: "Ophthalmology", icon: "👁️", count: 12 },
  { id: "dermatology", name: "Dermatology", icon: "✨", count: 15 },
  { id: "cardiology", name: "Cardiology", icon: "❤️", count: 8 },
  { id: "orthopaedics", name: "Orthopaedics", icon: "🦴", count: 10 },
];

// ---------- Doctors ----------

export const doctors: Doctor[] = [
  {
    id: "d1",
    slug: "dr-tendai-moyo",
    name: "Dr. Tendai Moyo",
    speciality: "General Practitioner",
    specialityId: "general-practice",
    qualifications: "MBChB (UZ), MRCGP",
    location: "Parirenyatwa Hospital",
    city: "Harare",
    rating: 4.9,
    reviews: 127,
    fee: { min: 25, max: 40, currency: "USD" },
    available: "today",
    avatar: initials("Dr. Tendai Moyo"),
    gender: "male",
    languages: ["English", "Shona"],
    types: ["In-person", "Online"],
    bio: "Family physician with 10+ years caring for patients in Harare. Special interest in preventive medicine and chronic disease management.",
  },
  {
    id: "d2",
    slug: "dr-sarah-ncube",
    name: "Dr. Sarah Ncube",
    speciality: "Gynaecologist",
    specialityId: "gynaecology",
    qualifications: "MBChB, MMed O&G (UZ)",
    location: "Avenues Clinic",
    city: "Harare",
    rating: 4.8,
    reviews: 203,
    fee: { min: 40, max: 60, currency: "USD" },
    available: "tomorrow",
    avatar: initials("Dr. Sarah Ncube"),
    gender: "female",
    languages: ["English", "Ndebele", "Shona"],
    types: ["In-person", "Online"],
    bio: "Board-certified gynaecologist focused on women's health, fertility and minimally-invasive surgery.",
  },
  {
    id: "d3",
    slug: "dr-farai-mutasa",
    name: "Dr. Farai Mutasa",
    speciality: "Dentist",
    specialityId: "dentistry",
    qualifications: "BDS (UZ), MFDS RCS",
    location: "Sam Levy's",
    city: "Borrowdale",
    rating: 4.7,
    reviews: 89,
    fee: { min: 30, max: 50, currency: "USD" },
    available: "today",
    avatar: initials("Dr. Farai Mutasa"),
    gender: "male",
    languages: ["English", "Shona"],
    types: ["In-person"],
    bio: "Cosmetic and restorative dentist passionate about gentle, modern dental care for the whole family.",
  },
  {
    id: "d4",
    slug: "dr-rumbi-chigwe",
    name: "Dr. Rumbi Chigwe",
    speciality: "Paediatrician",
    specialityId: "paediatrics",
    qualifications: "MBChB, FCPaed(SA)",
    location: "West End Hospital",
    city: "Harare",
    rating: 4.9,
    reviews: 156,
    fee: { min: 35, max: 55, currency: "USD" },
    available: "today",
    avatar: initials("Dr. Rumbi Chigwe"),
    gender: "female",
    languages: ["English", "Shona"],
    types: ["In-person", "Online"],
    bio: "Paediatrician dedicated to evidence-based care for newborns, children and adolescents.",
  },
  {
    id: "d5",
    slug: "dr-simba-dube",
    name: "Dr. Simba Dube",
    speciality: "Ophthalmologist",
    specialityId: "ophthalmology",
    qualifications: "MBChB, FCOphth(SA)",
    location: "Eye Centre",
    city: "Bulawayo",
    rating: 4.6,
    reviews: 64,
    fee: { min: 45, max: 70, currency: "USD" },
    available: "this-week",
    avatar: initials("Dr. Simba Dube"),
    gender: "male",
    languages: ["English", "Ndebele", "Shona"],
    types: ["In-person"],
    bio: "Eye surgeon with sub-specialty in cataract and refractive surgery. 13+ years of clinical experience.",
  },
  {
    id: "d6",
    slug: "dr-nyasha-mlambo",
    name: "Dr. Nyasha Mlambo",
    speciality: "Dermatologist",
    specialityId: "dermatology",
    qualifications: "MBChB, MMed Derm",
    location: "Derma Clinic",
    city: "Avondale",
    rating: 4.8,
    reviews: 112,
    fee: { min: 35, max: 50, currency: "USD" },
    available: "today",
    avatar: initials("Dr. Nyasha Mlambo"),
    gender: "female",
    languages: ["English", "Shona"],
    types: ["In-person", "Online"],
    bio: "Dermatologist focused on medical and cosmetic skin care for African skin types.",
  },
  {
    id: "d7",
    slug: "dr-takunda-chirwa",
    name: "Dr. Takunda Chirwa",
    speciality: "Cardiologist",
    specialityId: "cardiology",
    qualifications: "MBChB, FCP(SA) Cardiology",
    location: "Heart Centre",
    city: "Borrowdale",
    rating: 4.7,
    reviews: 78,
    fee: { min: 60, max: 100, currency: "USD" },
    available: "this-week",
    avatar: initials("Dr. Takunda Chirwa"),
    gender: "male",
    languages: ["English", "Shona"],
    types: ["In-person", "Online"],
    bio: "Interventional cardiologist with a special interest in preventive cardiology and heart failure.",
  },
  {
    id: "d8",
    slug: "dr-grace-moyo",
    name: "Dr. Grace Moyo",
    speciality: "General Practitioner",
    specialityId: "general-practice",
    qualifications: "MBChB (UZ)",
    location: "Mutare General",
    city: "Mutare",
    rating: 4.5,
    reviews: 45,
    fee: { min: 20, max: 35, currency: "USD" },
    available: "today",
    avatar: initials("Dr. Grace Moyo"),
    gender: "female",
    languages: ["English", "Shona"],
    types: ["In-person", "Online"],
    bio: "Family doctor offering compassionate primary care to the Manicaland community.",
  },
];

// ---------- Appointments ----------

const APPT_DATE = "2025-01-15";

export const appointments: Appointment[] = [
  {
    id: "a1",
    doctorId: "d1",
    date: APPT_DATE,
    time: "9:00 AM",
    patientName: "Rumbi Chikwanha",
    type: "In-person",
    status: "confirmed",
    amount: 35,
    currency: "USD",
  },
  {
    id: "a2",
    doctorId: "d1",
    date: APPT_DATE,
    time: "9:30 AM",
    patientName: "Farai Madzonga",
    type: "Online",
    status: "confirmed",
    amount: 30,
    currency: "USD",
  },
  {
    id: "a3",
    doctorId: "d1",
    date: APPT_DATE,
    time: "10:00 AM",
    patientName: "Tatenda Nyoni",
    type: "In-person",
    status: "pending",
    amount: 40,
    currency: "USD",
  },
  {
    id: "a4",
    doctorId: "d1",
    date: APPT_DATE,
    time: "11:00 AM",
    patientName: "Chipo Mureza",
    type: "In-person",
    status: "confirmed",
    amount: 35,
    currency: "USD",
  },
  {
    id: "a5",
    doctorId: "d1",
    date: APPT_DATE,
    time: "2:00 PM",
    patientName: "Simba Katsande",
    type: "Online",
    status: "confirmed",
    amount: 25,
    currency: "USD",
  },
  {
    id: "a6",
    doctorId: "d2",
    date: APPT_DATE,
    time: "8:30 AM",
    patientName: "Memory Banda",
    type: "In-person",
    status: "confirmed",
    amount: 50,
    currency: "USD",
  },
];

// ---------- Convenience selectors ----------

export const getDoctorBySlug = (slug: string) =>
  doctors.find((d) => d.slug === slug);

export const getDoctorById = (id: string) => doctors.find((d) => d.id === id);

export const getAppointmentsForDoctor = (doctorId: string) =>
  appointments.filter((a) => a.doctorId === doctorId);

export const getSpecialityById = (id: string) =>
  specialities.find((s) => s.id === id);

export const formatFee = (fee: Fee) => `$${fee.min}-${fee.max}`;

export const availabilityLabel = (a: Availability) =>
  a === "today"
    ? "Available today"
    : a === "tomorrow"
    ? "Available tomorrow"
    : "This week";
