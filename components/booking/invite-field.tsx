"use client";

import { TextField } from "@/components/ui/foundations";
import { useEffect, useRef } from "react";

export function InviteField() {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get(
      "invite",
    );
    if (input.current && token && /^[a-f0-9]{64}$/.test(token)) {
      input.current.value = token;
      history.replaceState(
        history.state,
        "",
        location.pathname + location.search,
      );
    }
  }, []);
  return (
    <TextField
      label="Invitation code"
      ref={input}
      type="password"
      name="invite"
      autoComplete="off"
      maxLength={64}
      required
    />
  );
}
