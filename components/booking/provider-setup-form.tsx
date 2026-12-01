"use client";
import { startTransition, useActionState } from "react";
import { Button, Notice, TextField } from "@/components/ui/foundations";
import type { ProfileFacts } from "@/lib/onboarding/practice";
import { saveSetup } from "@/app/practice/onboarding/actions";

function ProfessionalFields({ profile }: { profile?: ProfileFacts }) {
  return (
    <>
      <TextField
        label="Discipline"
        name="discipline"
        required
        minLength={2}
        maxLength={120}
        defaultValue={profile?.discipline}
      />
      <TextField
        label="Professional qualifications"
        name="qualifications"
        required
        minLength={2}
        maxLength={120}
        defaultValue={profile?.qualifications}
      />
      <TextField
        label="Languages (optional)"
        name="languages"
        hint="Separate languages with commas."
        maxLength={180}
        defaultValue={profile?.languages.join(", ")}
      />
      <label className="setup-field">
        Biography (optional)
        <textarea
          name="biography"
          maxLength={1200}
          rows={3}
          defaultValue={profile?.biography}
        />
      </label>
    </>
  );
}
export function SetupForm({
  part,
  owner,
  kind,
  team = [],
  profile,
  revision,
}: {
  part: "practice" | "service" | "profile";
  owner?: string;
  kind?: "individual" | "clinic";
  team?: { id: string; name: string }[];
  profile?: ProfileFacts;
  revision?: number;
}) {
  const [state, action, pending] = useActionState(saveSetup, {});
  return (
    <form
      className="setup-form"
      action={action}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      <input type="hidden" name="part" value={part} />
      {part === "practice" ? (
        <>
          <fieldset className="setup-options">
            <legend>Who is the practice for?</legend>
            <label>
              <input type="radio" name="kind" value="individual" required /> My
              individual practice
            </label>
            <label>
              <input type="radio" name="kind" value="clinic" required /> A
              clinic team
            </label>
          </fieldset>
          <TextField
            label="Practice or facility name"
            name="name"
            autoComplete="organization"
            required
            maxLength={120}
            minLength={2}
          />
          <TextField
            label="City or town"
            name="city"
            autoComplete="address-level2"
            required
            maxLength={120}
            minLength={2}
          />
        </>
      ) : (
        <>
          {part === "service" &&
            (kind === "individual" ? (
              <TextField
                label="Professional display name"
                name="name"
                defaultValue={owner}
                required
                minLength={2}
                maxLength={120}
              />
            ) : (
              <label className="setup-field">
                Practitioner
                <select name="practitioner" required defaultValue="">
                  <option value="" disabled>
                    Choose an invited practitioner
                  </option>
                  {team.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          <ProfessionalFields profile={profile} />
          {part === "service" ? (
            <>
              <TextField
                label="Visit or service name"
                name="service"
                minLength={2}
                maxLength={120}
                required
              />
              <div className="setup-pair">
                <TextField
                  label="Consultation fee (USD)"
                  name="fee"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={100000}
                  step="0.01"
                  required
                />
                <TextField
                  label="Visit length (minutes)"
                  name="minutes"
                  type="number"
                  min={15}
                  max={180}
                  step={15}
                  defaultValue={30}
                  required
                />
              </div>
            </>
          ) : (
            <input type="hidden" name="revision" value={revision} />
          )}
        </>
      )}
      {state.error && (
        <Notice tone="danger" announce="alert">
          {state.error}
        </Notice>
      )}
      {state.message && <Notice tone="success">{state.message}</Notice>}
      <Button type="submit" pending={pending}>
        {pending
          ? "Saving…"
          : part === "practice"
            ? "Save practice details"
            : part === "service"
              ? "Save practitioner and service"
              : "Save profile changes"}
      </Button>
    </form>
  );
}
