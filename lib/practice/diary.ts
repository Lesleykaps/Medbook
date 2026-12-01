import { db, transaction } from "@/lib/booking/clinic-database";
import { BookingError } from "@/lib/booking/operations";
import { localDay, validDay } from "@/lib/booking/reception-types";
import {
  appointmentStatusLabels,
  timeLabel,
  type Actor,
} from "@/lib/booking/types";
import { branchesFor, branchScope, audit, type Queryable } from "./access";
import { offeringsFor } from "./settings";
export const calendarViews = ["day", "week", "month", "agenda"] as const;
export type CalendarView = (typeof calendarViews)[number];
export type DiaryQuery = {
  branch?: string;
  doctor?: string;
  date?: string;
  view?: string;
};
export const plusDays = (day: string, n: number) =>
  new Date(Date.parse(day + "T12:00:00Z") + n * 86400000)
    .toISOString()
    .slice(0, 10);
export function periodFor(day: string, view: CalendarView) {
  const date = new Date(day + "T12:00:00Z"),
    monday = plusDays(day, -((date.getUTCDay() + 6) % 7)),
    first = day.slice(0, 8) + "01";
  if (view === "month") {
    const following = new Date(first + "T12:00:00Z");
    following.setUTCMonth(following.getUTCMonth() + 1);
    const prior = new Date(first + "T12:00:00Z");
    prior.setUTCMonth(prior.getUTCMonth() - 1);
    return {
      from: first,
      to: following.toISOString().slice(0, 10),
      previous: prior.toISOString().slice(0, 10),
      next: following.toISOString().slice(0, 10),
    };
  }
  const length = view === "day" ? 1 : 7,
    from = view === "week" ? monday : day;
  return {
    from,
    to: plusDays(from, length),
    previous: plusDays(day, -length),
    next: plusDays(day, length),
  };
}
export function daysIn(from: string, to: string) {
  const list: string[] = [];
  for (let day = from; day < to; day = plusDays(day, 1)) list.push(day);
  return list;
}
export type DiaryEvent = {
  day: string;
  time: string;
  at: string;
  reference: string | null;
  patient: string | null;
  doctor: string;
  service: string;
  status: string;
  minutes: number;
  kind: "booked" | "blocked" | "break";
};
async function diaryScope(actor: Actor, q: DiaryQuery, c: Queryable) {
  const branches = await branchesFor(actor, c);
  const selected =
    q.branch === undefined
      ? branches[0]
      : branches.find((b) => b.id === q.branch);
  if (!selected)
    throw new BookingError("This branch is outside your practice access.");
  const offerings = (await offeringsFor(actor, c)).filter(
    (o) => o.branch === selected.id,
  );
  if (q.doctor && !offerings.some((o) => o.person === q.doctor))
    throw new BookingError("This practitioner is outside the selected branch.");
  const day = q.date ?? localDay(new Date());
  if (!validDay(day) || day < "2000-01-01" || day > "2099-12-31")
    throw new BookingError("Choose a valid diary date.");
  return { branches, branch: selected, offerings, person: q.doctor ?? "", day };
}
const visitRows = `FROM appointments ap JOIN schedule_slots s ON s.id=ap.slot_id JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
 JOIN clinics c ON (c.workspace_id,c.id)=(d.workspace_id,d.clinic_id)
 JOIN accounts a ON a.workspace_id=c.workspace_id AND a.id=$2 AND a.role=$3
 JOIN accounts doc ON (doc.workspace_id,doc.id)=(d.workspace_id,d.practitioner_id)
 JOIN appointment_agreements g ON (g.workspace_id,g.reference)=(ap.workspace_id,ap.reference)
 WHERE c.workspace_id=$1 AND c.id=$4 AND ${branchScope} AND (a.role<>'doctor' OR d.practitioner_id=a.id)
 AND ($5='' OR d.practitioner_id=$5) AND s.starts_at>=($6::date::timestamp AT TIME ZONE 'Africa/Harare')
 AND s.starts_at<($7::date::timestamp AT TIME ZONE 'Africa/Harare')`;
export async function practiceDiary(actor: Actor, q: DiaryQuery) {
  const scope = await diaryScope(actor, q, db());
  const view = calendarViews.includes(q.view as CalendarView)
    ? (q.view as CalendarView)
    : "week";
  const period = periodFor(scope.day, view),
    args = [
      actor.workspace,
      actor.account,
      actor.role,
      scope.branch.id,
      scope.person,
      period.from,
      period.to,
    ];
  const [bookings, blocks, breaks] = await Promise.all([
    db().query(
      `SELECT s.starts_at,ap.reference,(SELECT p.name FROM accounts p WHERE (p.workspace_id,p.id)=(ap.workspace_id,ap.patient_id)) AS patient,doc.name doctor,g.service_name service,g.minutes,CASE WHEN ap.status='awaiting_payment' AND ap.hold_until<=now() THEN 'expired' WHEN ap.status='pending_review' AND ap.hold_until<=now() THEN 'request_expired' ELSE ap.status END AS status,'booked' kind ${visitRows}`,
      args,
    ),
    db().query(
      `SELECT s.starts_at, NULL::text reference,NULL::text patient,doc.name doctor,'Blocked time' service,v.minutes,'Blocked' status,'blocked' kind
 FROM schedule_slots s JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id) JOIN visit_types v ON (v.workspace_id,v.id)=(s.workspace_id,s.visit_type_id)
 JOIN clinics c ON (c.workspace_id,c.id)=(d.workspace_id,d.clinic_id) JOIN accounts a ON a.workspace_id=c.workspace_id AND a.id=$2 AND a.role=$3 JOIN accounts doc ON (doc.workspace_id,doc.id)=(d.workspace_id,d.practitioner_id)
 WHERE c.workspace_id=$1 AND c.id=$4 AND ${branchScope} AND (a.role<>'doctor' OR d.practitioner_id=a.id) AND ($5='' OR d.practitioner_id=$5)
 AND s.published AND s.blocked AND s.starts_at>=($6::date::timestamp AT TIME ZONE 'Africa/Harare') AND s.starts_at<($7::date::timestamp AT TIME ZONE 'Africa/Harare')
 AND NOT EXISTS(SELECT FROM reserved_slots b WHERE b.slot_id=s.id)`,
      args,
    ),
    db().query(
      `WITH days AS (SELECT $6::date+i AS day FROM generate_series(0,$7::date-$6::date-1)i),
 working AS (SELECT d.workspace_id,d.id,d.practitioner_id,doc.name,days.day FROM doctors d CROSS JOIN days JOIN accounts doc ON true
 JOIN clinics c ON (c.workspace_id,c.id)=(d.workspace_id,d.clinic_id) JOIN accounts a ON a.workspace_id=c.workspace_id AND a.id=$2 AND a.role=$3
 WHERE (doc.workspace_id,doc.id)=(d.workspace_id,d.practitioner_id) AND c.workspace_id=$1 AND c.id=$4 AND ${branchScope}
 AND (a.role<>'doctor' OR d.practitioner_id=a.id) AND ($5='' OR d.practitioner_id=$5) AND NOT EXISTS(SELECT FROM doctor_days_off x WHERE (x.workspace_id,x.doctor_id,x.day)=(d.workspace_id,d.id,days.day))),
 periods AS (SELECT w.*,h.start_minute,h.end_minute FROM working w JOIN weekly_hours h ON (h.workspace_id,h.doctor_id)=(w.workspace_id,w.id) AND h.weekday=extract(isodow FROM w.day)
 WHERE NOT EXISTS(SELECT FROM exceptional_hours x WHERE (x.workspace_id,x.doctor_id,x.day)=(w.workspace_id,w.id,w.day))
 UNION ALL SELECT w.*,x.start_minute,x.end_minute FROM working w JOIN exceptional_hours x ON (x.workspace_id,x.doctor_id,x.day)=(w.workspace_id,w.id,w.day)),
 gaps AS (SELECT *,lead(start_minute) OVER(PARTITION BY id,day ORDER BY start_minute) AS next_start FROM periods)
 SELECT DISTINCT (day::timestamp+make_interval(mins=>end_minute)) AT TIME ZONE 'Africa/Harare' AS starts_at,NULL::text reference,NULL::text patient,name doctor,'Break' service,
 next_start-end_minute minutes,'Break' status,'break' kind FROM gaps WHERE next_start>end_minute`,
      args,
    ),
  ]);
  const events: DiaryEvent[] = [
    ...bookings.rows,
    ...blocks.rows,
    ...breaks.rows,
  ]
    .sort(
      (a, b) =>
        a.starts_at - b.starts_at ||
        (a.reference ?? "").localeCompare(b.reference ?? ""),
    )
    .map((r) => ({
      ...r,
      at: r.starts_at.toISOString(),
      day: localDay(r.starts_at),
      time: timeLabel(r.starts_at.toISOString()),
    }));
  return { ...scope, view, period, events };
}
export async function dailyExport(
  actor: Actor,
  q: DiaryQuery,
  format: "csv" | "print",
) {
  return transaction(async (c) => {
    const active = await c.query(
      "SELECT id FROM accounts WHERE workspace_id=$1 AND id=$2 AND role=$3 AND disabled_at IS NULL FOR SHARE",
      [actor.workspace, actor.account, actor.role],
    );
    if (!active.rowCount)
      throw new BookingError("Your practice access has ended.");
    const scope = await diaryScope(actor, q, c);
    const { rows } = await c.query(
      `SELECT s.starts_at,ap.reference,doc.name AS doctor,CASE WHEN ap.status='awaiting_payment' AND ap.hold_until<=now() THEN 'expired' WHEN ap.status='pending_review' AND ap.hold_until<=now() THEN 'request_expired' ELSE ap.status END AS status ${visitRows} ORDER BY s.starts_at,doc.name,ap.reference`,
      [
        actor.workspace,
        actor.account,
        actor.role,
        scope.branch.id,
        scope.person,
        scope.day,
        plusDays(scope.day, 1),
      ],
    );
    await audit(
      c,
      actor,
      "diary_" + format,
      scope.day,
      scope.branch.id,
      "daily_diary",
      String(rows.length) + " rows",
    );
    return {
      branch: scope.branch.name,
      day: scope.day,
      rows: rows.map((r) => [
        timeLabel(r.starts_at.toISOString()),
        r.reference,
        r.doctor,
        appointmentStatusLabels[
          r.status as keyof typeof appointmentStatusLabels
        ],
      ]),
    };
  });
}
export const exportColumns = [
  "Time (CAT)",
  "Appointment reference",
  "Practitioner",
  "Appointment status",
];
export function csvField(raw: string) {
  const s = /^\s*[=+@\-\t\r\n]/.test(raw) ? "'" + raw : raw;
  return '"' + s.replaceAll('"', '""') + '"';
}
