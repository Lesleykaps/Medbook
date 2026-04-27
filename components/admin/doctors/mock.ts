import { doctors as base, type Doctor } from "@/lib/data";

export type AdminStatus = "active" | "pending" | "suspended";

export type AdminDoctor = Doctor & {
  status: AdminStatus;
  patients: number;
  joinedAt: string; // yyyy-mm-dd
  email: string;
  phone: string;
};

const EXTRA: Omit<AdminDoctor, keyof Doctor>[] = [
  // status, patients, joined, email, phone for each base doctor (8)
  { status: "active",    patients: 412, joinedAt: "2023-04-12", email: "tendai.moyo@medbook.zw",     phone: "+263 772 145 388" },
  { status: "active",    patients: 287, joinedAt: "2023-07-02", email: "chipo.nyathi@medbook.zw",    phone: "+263 778 902 411" },
  { status: "pending",   patients: 0,   joinedAt: "2026-04-25", email: "farai.sibanda@medbook.zw",   phone: "+263 712 558 109" },
  { status: "active",    patients: 198, joinedAt: "2023-09-14", email: "rumbi.mupasiri@medbook.zw",  phone: "+263 772 661 240" },
  { status: "active",    patients: 354, joinedAt: "2024-01-05", email: "tatenda.dube@medbook.zw",    phone: "+263 778 332 581" },
  { status: "suspended", patients: 89,  joinedAt: "2024-03-18", email: "memory.banda@medbook.zw",    phone: "+263 772 110 904" },
  { status: "active",    patients: 246, joinedAt: "2024-06-21", email: "tinashe.gondo@medbook.zw",   phone: "+263 712 884 226" },
  { status: "pending",   patients: 0,   joinedAt: "2026-04-22", email: "nyasha.hove@medbook.zw",     phone: "+263 772 226 718" },
];

// 4 synthetic extra doctors to mix things up
const SYNTHETIC: AdminDoctor[] = [
  {
    id: "d9",
    slug: "dr-kuda-mhlanga",
    name: "Dr. Kuda Mhlanga",
    speciality: "Pulmonology",
    specialityId: "pulmonology",
    qualifications: "MBChB, FRCP",
    location: "Mater Dei Hospital",
    city: "Bulawayo",
    rating: 4.6,
    reviews: 58,
    fee: { min: 35, max: 55, currency: "USD" },
    available: "this-week",
    avatar: "KM",
    gender: "male",
    languages: ["English", "Ndebele"],
    types: ["In-person"],
    bio: "Pulmonologist specialising in asthma and COPD management.",
    status: "pending",
    patients: 0,
    joinedAt: "2026-04-26",
    email: "kuda.mhlanga@medbook.zw",
    phone: "+263 778 411 003",
  },
  {
    id: "d10",
    slug: "dr-shamiso-marufu",
    name: "Dr. Shamiso Marufu",
    speciality: "Dermatology",
    specialityId: "dermatology",
    qualifications: "MBChB, MMed (Derm)",
    location: "Avenues Clinic",
    city: "Harare",
    rating: 4.8,
    reviews: 142,
    fee: { min: 40, max: 60, currency: "USD" },
    available: "today",
    avatar: "SM",
    gender: "female",
    languages: ["English", "Shona"],
    types: ["In-person", "Online"],
    bio: "Board-certified dermatologist treating skin, hair and nail conditions.",
    status: "active",
    patients: 312,
    joinedAt: "2023-11-08",
    email: "shamiso.marufu@medbook.zw",
    phone: "+263 772 005 992",
  },
  {
    id: "d11",
    slug: "dr-brian-ncube",
    name: "Dr. Brian Ncube",
    speciality: "Orthopedics",
    specialityId: "orthopedics",
    qualifications: "MBChB, FCS (Ortho)",
    location: "St Anne's Hospital",
    city: "Harare",
    rating: 4.7,
    reviews: 96,
    fee: { min: 50, max: 80, currency: "USD" },
    available: "this-week",
    avatar: "BN",
    gender: "male",
    languages: ["English", "Ndebele", "Shona"],
    types: ["In-person"],
    bio: "Orthopedic surgeon focused on joint replacement and sports injuries.",
    status: "active",
    patients: 178,
    joinedAt: "2024-02-14",
    email: "brian.ncube@medbook.zw",
    phone: "+263 712 663 008",
  },
  {
    id: "d12",
    slug: "dr-vimbai-tafara",
    name: "Dr. Vimbai Tafara",
    speciality: "Psychiatry",
    specialityId: "psychiatry",
    qualifications: "MBChB, MMed (Psych)",
    location: "Borrowdale Medical Centre",
    city: "Harare",
    rating: 4.9,
    reviews: 73,
    fee: { min: 45, max: 65, currency: "USD" },
    available: "tomorrow",
    avatar: "VT",
    gender: "female",
    languages: ["English", "Shona"],
    types: ["Online"],
    bio: "Psychiatrist offering anxiety, depression and trauma-focused care.",
    status: "suspended",
    patients: 134,
    joinedAt: "2024-08-30",
    email: "vimbai.tafara@medbook.zw",
    phone: "+263 778 449 220",
  },
];

export function buildAdminDoctors(): AdminDoctor[] {
  const merged: AdminDoctor[] = base.map((d, i) => ({ ...d, ...EXTRA[i]! }));
  return [...merged, ...SYNTHETIC];
}
