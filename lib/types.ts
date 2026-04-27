export type Speciality = {
  id: string;
  name: string;
  description: string;
  icon: string; // lucide icon name
  doctorCount: number;
};

export type Doctor = {
  id: string;
  slug: string;
  name: string;
  title: string;
  speciality: string;
  specialityId: string;
  bio: string;
  city: string;
  hospital: string;
  rating: number;
  reviewsCount: number;
  experienceYears: number;
  consultationFee: number; // USD
  languages: string[];
  avatar: string;
  cover?: string;
  verified: boolean;
  nextAvailable: string; // ISO
  // weekly availability slot times by weekday key
  availability: Record<
    "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun",
    string[]
  >;
};

export type Appointment = {
  id: string;
  patientName: string;
  patientAvatar: string;
  doctorId: string;
  date: string; // ISO
  time: string;
  status: "upcoming" | "completed" | "cancelled";
  type: "Consultation" | "Follow-up" | "Check-up";
  paymentMethod: "EcoCash" | "OneMoney" | "Cash";
  amount: number;
};

export type Testimonial = {
  id: string;
  name: string;
  role: string;
  avatar: string;
  quote: string;
  rating: number;
};
