"use client";
import { useState } from "react";
import Link from "next/link";
import type { ExpansionLimits } from "@/lib/billing/entitlements";
import type { PracticeBranch } from "@/lib/practice/access";
import { PracticeForm } from "./practice-form";
export function StaffInvitation({
  branches,
  owner,
  limits,
}: {
  branches: PracticeBranch[];
  owner: boolean;
  limits: Pick<ExpansionLimits, "doctor" | "receptionist">;
}) {
  const roles = [
    ...(!limits.receptionist ? ["receptionist"] : []),
    ...(!limits.doctor ? ["doctor"] : []),
    ...(owner ? ["admin"] : []),
  ];
  const [selectedRole, setRole] = useState("receptionist");
  const role = roles.includes(selectedRole) ? selectedRole : "";
  const notices = [
    ...new Set([limits.doctor, limits.receptionist].filter(Boolean)),
  ];
  return (
    <>
      {notices.length > 0 && (
        <div className="practice-notice">
          {notices.map((notice) => (
            <p key={notice}>{notice}</p>
          ))}
          {owner && <Link href="/practice/billing">Review subscription</Link>}
        </div>
      )}
      {roles.length > 0 && (
        <PracticeForm op="invite" label="Create invitation">
          <label>
            Full name
            <input
              name="name"
              required
              minLength={2}
              maxLength={120}
              autoComplete="off"
            />
          </label>
          <label>
            Staff email
            <input type="email" name="email" required autoComplete="off" />
          </label>
          <label>
            Role
            <select
              name="role"
              required
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="" disabled>
                Choose a staff role
              </option>
              {!limits.receptionist && (
                <option value="receptionist">Receptionist</option>
              )}
              {!limits.doctor && <option value="doctor">Practitioner</option>}
              {owner && <option value="admin">Practice manager</option>}
            </select>
          </label>
          {role && role !== "admin" && (
            <label>
              Assigned branch
              <select name="branch" required>
                {branches.map((b) => (
                  <option value={b.id} key={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {role === "doctor" && (
            <label>
              Discipline
              <input name="discipline" required maxLength={120} />
            </label>
          )}
          {role && (
            <p className="practice-muted">
              {role === "admin"
                ? "Managers can view all practice branches, configure services and manage clinic staff."
                : role === "doctor"
                  ? "Practitioners see their own diary and can publish hours for their assigned services."
                  : "Receptionists can book, check patients in and manage reminders at their assigned branch."}
            </p>
          )}
          <input type="hidden" name="reason" value="staffing" />
        </PracticeForm>
      )}
    </>
  );
}
