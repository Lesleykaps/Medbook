import {
  Stethoscope,
  Users,
  CalendarDays,
  DollarSign,
  Star,
  XCircle,
} from "lucide-react";
import { AdminMetric } from "@/components/admin/admin-metric";
import {
  AppointmentsLineChart,
  SpecialityBarChart,
  ConsultTypesDonut,
} from "@/components/admin/dashboard-charts";
import { PlatformActivity } from "@/components/admin/platform-activity";

export default function AdminDashboardPage() {
  return (
    <div className="space-y-6 max-w-[1400px] mx-auto">
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight">
          Dashboard
        </h1>
        <p className="text-sm text-white/60 mt-1">
          Live snapshot of MedBook Zimbabwe across doctors, patients and revenue.
        </p>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <AdminMetric
          label="Total Doctors"
          value="247"
          delta="+8"
          icon={Stethoscope}
          tone="teal"
          hint="this month"
        />
        <AdminMetric
          label="Active Patients"
          value="15,420"
          delta="+12.4%"
          icon={Users}
          tone="blue"
          hint="last 30 days"
        />
        <AdminMetric
          label="Today's Appointments"
          value="89"
          delta="+6"
          icon={CalendarDays}
          tone="green"
          hint="vs. yesterday"
        />
        <AdminMetric
          label="Revenue"
          value="$12,450"
          delta="+18.3%"
          icon={DollarSign}
          tone="teal"
          hint="this month"
        />
        <AdminMetric
          label="Avg Rating"
          value="4.7"
          delta="+0.1"
          icon={Star}
          tone="amber"
          hint="across all doctors"
        />
        <AdminMetric
          label="Cancellation Rate"
          value="4.2%"
          delta="-0.6%"
          deltaPositive
          icon={XCircle}
          tone="green"
          hint="lower is better"
        />
      </div>

      {/* Charts row */}
      <div className="grid lg:grid-cols-[1.6fr_1fr] gap-6">
        <ChartCard
          title="Appointments over time"
          subtitle="Last 30 days · daily volume"
          legend={
            <span className="inline-flex items-center gap-2 text-xs text-white/60">
              <span className="w-2.5 h-2.5 rounded-full bg-accent" />
              Bookings
            </span>
          }
        >
          <AppointmentsLineChart />
        </ChartCard>

        <ChartCard
          title="Consultation types"
          subtitle="In-person vs Online"
        >
          <ConsultTypesDonut />
        </ChartCard>
      </div>

      <ChartCard
        title="Top specialities"
        subtitle="Bookings by speciality this month"
      >
        <SpecialityBarChart />
      </ChartCard>

      {/* Activity */}
      <PlatformActivity />
    </div>
  );
}

function ChartCard({
  title,
  subtitle,
  legend,
  children,
}: {
  title: string;
  subtitle?: string;
  legend?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-[#111113] border border-white/[0.06] rounded-[14px] p-5 md:p-6">
      <header className="flex items-start justify-between gap-3 mb-4 flex-wrap">
        <div>
          <h2 className="font-display font-semibold text-base">{title}</h2>
          {subtitle && (
            <p className="text-xs text-white/50 mt-0.5">{subtitle}</p>
          )}
        </div>
        {legend}
      </header>
      {children}
    </section>
  );
}
