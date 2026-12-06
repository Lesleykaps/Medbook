"use client";

import { useActionState, useState } from "react";
import { Button, Notice, TextField } from "@/components/ui/foundations";
import { openDeskAppointment } from "./reference-actions";

export function ReferenceLookup() {
  const [reference, setReference] = useState("");
  const [state, lookup, pending] = useActionState(openDeskAppointment, {});
  return (
    <section className="desk-reference-lookup" aria-label="Find an appointment">
      <form className="desk-lookup" action={lookup}>
        <TextField
          label="Booking reference"
          name="reference"
          type="search"
          value={reference}
          onChange={(event) => setReference(event.target.value)}
          maxLength={32}
          autoComplete="off"
          spellCheck={false}
          hint="Search any date at your assigned clinic using the full reference."
          error={state.outcome === "invalid" ? "Enter a full booking reference beginning with MB-." : undefined}
          required
        />
        <Button type="submit" variant="secondary" pending={pending}>
          {pending ? "Finding appointment…" : "Find appointment"}
        </Button>
      </form>
      {state.outcome === "not-found" && (
        <Notice tone="info">
          No matching appointment at your assigned clinic. Check the reference and try again.
        </Notice>
      )}
    </section>
  );
}
