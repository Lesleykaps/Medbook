"use client";

import { useRef, useState } from "react";
import { Button, Notice, TextField } from "./foundations";

export function FoundationExamples() {
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const field = useRef<HTMLInputElement>(null);
  return (
    <form
      className="gallery-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!label.trim()) {
          setSaved("");
          setError("Enter a label to see the saved state.");
          field.current?.focus();
          return;
        }
        setError("");
        setSaved(label.trim());
      }}
    >
      <TextField
        ref={field}
        label="Example label"
        hint="This example lasts until you leave this page."
        error={error}
        required
        maxLength={80}
        value={label}
        onChange={(event) => {
          setLabel(event.target.value);
          setError("");
          setSaved("");
        }}
      />
      <div className="gallery-actions">
        <Button type="submit">Save example</Button>
        <Button
          variant="secondary"
          onClick={() => {
            setLabel("");
            setError("");
            setSaved("");
            field.current?.focus();
          }}
        >
          Reset
        </Button>
      </div>
      {saved && (
        <Notice tone="success" title="Example saved">
          {saved}
        </Notice>
      )}
    </form>
  );
}
