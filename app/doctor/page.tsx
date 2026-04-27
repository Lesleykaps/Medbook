import { CalendarDays, Clock, DollarSign, Star } from "lucide-react";
import { getAppointmentsForDoctor, getDoctorById } from "@/lib/data";
import { MetricCard } from "@/components/doctor/metric-card";
import { TodaysSchedule } from "@/components/doctor/todays-schedule";
import { RecentActivity } from "@/components/doctor/recent-activity";
import { UpcomingWeek } from "@/components/doctor/upcoming-week";

export default function DoctorOverviewPage() {
  const doctor = getDoctorById("d1")!;
  const appointments = getAppointmentsForDoctor(doctor.id);

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto">
      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Today's Appointments"
          value={8}
          delta="+2"
          icon={CalendarDays}
          tone="teal"
          hint="vs. yesterday"
        />
        <MetricCard
          label="Pending"
          value={3}
          icon={Clock}
          tone="amber"
          hint="awaiting confirmation"
        />
        <MetricCard
          label="This Month"
          value="$2,340"
          delta="+12%"
          icon={DollarSign}
          tone="green"
          hint="vs. last month"
        />
        <MetricCard
          label="Rating"
          value={doctor.rating.toFixed(1)}
          icon={Star}
          tone="star"
          hint={`${doctor.reviews} reviews`}
        />
      </div>

      {/* Schedule + activity */}
      <div className="grid lg:grid-cols-[1fr_360px] gap-6">
        <TodaysSchedule appointments={appointments} />
        <RecentActivity />
      </div>

      {/* Upcoming week */}
      <UpcomingWeek />
    </div>
  );
}
