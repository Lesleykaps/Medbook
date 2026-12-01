"use client";

import { TextField } from "@/components/ui/foundations";
import { useEffect, useRef, useState } from "react";

export function InviteField({
  purpose = "invite",
  collapseEmailLink = false,
}: {
  purpose?: "invite" | "verify" | "reset";
  collapseEmailLink?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [linkFilled, setLinkFilled] = useState(false);
  useEffect(() => {
    function readLink() {
      const token = new URLSearchParams(window.location.hash.slice(1)).get(
        purpose === "invite" ? "invite" : "code",
      );
      if (input.current && token && /^[a-f0-9]{64}$/.test(token)) {
        input.current.value = token;
        input.current.defaultValue = token;
        if (collapseEmailLink) setLinkFilled(true);
        history.replaceState(
          history.state,
          "",
          location.pathname + location.search,
        );
      }
    }
    readLink();
    window.addEventListener("hashchange", readLink);
    return () => window.removeEventListener("hashchange", readLink);
  }, [purpose, collapseEmailLink]);
  const field = (
    <TextField
      label={
        purpose === "invite"
          ? "Invitation code"
          : purpose === "reset"
            ? "Recovery code"
            : "Verification code"
      }
      ref={input}
      type="password"
      name={purpose === "invite" ? "invite" : "code"}
      autoComplete="off"
      maxLength={64}
      required
    />
  );
  if (!collapseEmailLink) return field;
  return (
    <div>
      {linkFilled && <p className="ui-hint">Verification link received.</p>}
      <div hidden={linkFilled}>{field}</div>
    </div>
  );
}
