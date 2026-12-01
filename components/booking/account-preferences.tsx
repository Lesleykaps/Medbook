"use client";
import { useActionState } from "react";
import { Button, TextField } from "@/components/ui/foundations";
import { updatePreferences } from "@/app/patient-actions";
import {
  languages,
  type PatientPreferences,
} from "@/lib/booking/patient-fields";
export function AccountPreferences({
  prefs,
  emailAvailable,
}: {
  prefs: PatientPreferences;
  emailAvailable: boolean;
}) {
  const [state, action, pending] = useActionState(updatePreferences, {
    message: "",
    phoneError: undefined,
  });
  return (
    <form className="portal-panel portal-form" action={action}>
      <h2>Contact preferences</h2>
      <p>
        Your clinic can use these details to contact you about appointments.
      </p>
      <input type="hidden" name="revision" value={prefs.revision} />
      <TextField
        name="phone"
        type="tel"
        label="Phone number (optional)"
        autoComplete="tel"
        maxLength={25}
        defaultValue={prefs.phone}
        hint="Use your local number or the +263 country code."
        error={state.phoneError}
      />
      <label className="portal-field">
        Preferred language for clinic contact
        <select name="language" defaultValue={prefs.language}>
          {languages.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </label>
      {emailAvailable && prefs.verified && (
        <label className="portal-check">
          <input
            type="checkbox"
            name="email"
            defaultChecked={prefs.email_by_default}
          />
          <span>
            Preselect email updates for new bookings{" "}
            <small>
              You can change this when booking. Existing visits keep their own
              setting.
            </small>
          </span>
        </label>
      )}
      {(!emailAvailable || !prefs.verified) && prefs.email_by_default && (
        <input type="hidden" name="email" value="on" />
      )}
      <Button type="submit" pending={pending}>
        {pending ? "Saving…" : "Save preferences"}
      </Button>
      {state.message && (
        <p
          role={state.message === "Preferences saved." ? "status" : "alert"}
          className={
            state.message === "Preferences saved."
              ? "portal-feedback"
              : "portal-error"
          }
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
