import {
  practiceReasonLabels,
  type PracticeBranch,
} from "@/lib/practice/access";
import type { Offering } from "@/lib/practice/settings";
export function Reason() {
  return (
    <label>
      Reason for change
      <select name="reason" defaultValue="" required>
        <option disabled value="">
          Choose a reason
        </option>
        {Object.entries(practiceReasonLabels).map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
}
export function BranchSelect({
  branches,
  current,
}: {
  branches: PracticeBranch[];
  current?: string;
}) {
  return (
    <label>
      Branch
      <select name="branch" defaultValue={current ?? branches[0]?.id} required>
        {branches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function ServiceFields({ o }: { o?: Offering }) {
  return (
    <>
      <label>
        Service name
        <input
          name="service"
          defaultValue={o?.service}
          maxLength={120}
          required
        />
      </label>
      <label>
        Fee (USD)
        <input
          type="number"
          inputMode="decimal"
          name="fee"
          min="0"
          max="100000"
          step=".01"
          defaultValue={o ? (o.fee / 100).toFixed(2) : undefined}
          required
        />
      </label>
      <label>
        Visit duration (minutes)
        <input
          type="number"
          name="minutes"
          min="15"
          max="180"
          step="15"
          defaultValue={o?.minutes ?? 30}
          required
        />
      </label>
      <label>
        Buffer after visit (minutes)
        <input
          type="number"
          name="buffer"
          min="0"
          max="120"
          step="15"
          defaultValue={o?.buffer ?? 0}
          required
        />
        <small>
          Reserved for this practitioner across branches, including travel.
        </small>
      </label>
      <label>
        Booking mode
        <select
          name="bookingMode"
          defaultValue={o?.booking_mode ?? "instant"}
          required
        >
          <option value="instant">Instant booking</option>
          <option value="request">
            Request to book · practitioner approval
          </option>
        </select>
        <small>
          The branch’s review window applies to requests for this service.
        </small>
      </label>
      <label>
        Minimum booking notice (minutes)
        <input
          type="number"
          name="lead"
          min="0"
          max="10080"
          defaultValue={o?.lead ?? 0}
          required
        />
      </label>
      <label>
        Booking horizon (days)
        <input
          type="number"
          name="horizon"
          min="1"
          max="120"
          defaultValue={o?.horizon ?? 28}
          required
        />
      </label>
    </>
  );
}
