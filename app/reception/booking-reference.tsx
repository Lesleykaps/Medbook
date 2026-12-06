"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/foundations";

export function BookingReference({ reference }: { reference: string }) {
  const [feedback, setFeedback] = useState("");

  async function copy() {
    setFeedback("");
    try {
      await navigator.clipboard.writeText(reference);
      setFeedback("Booking reference copied.");
    } catch {
      setFeedback("Copy is unavailable. Select the reference to copy it manually.");
    }
  }

  return (
    <div className="desk-reference">
      <p className="desk-context">Booking reference: <code>{reference}</code></p>
      <Button variant="quiet" onClick={copy}>
        <Copy size={16} aria-hidden="true" />
        Copy reference
      </Button>
      <span className="desk-context" role="status">{feedback}</span>
    </div>
  );
}
