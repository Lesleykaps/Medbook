"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { refreshPayment } from "@/app/booking-actions";

export function PaymentRefresh({ reference }: { reference: string }) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  const check = useCallback(
    async (manual: boolean) => {
      if (inFlight.current) return;
      inFlight.current = true;
      if (manual) setChecking(true);
      try {
        const result = await refreshPayment(reference, manual);
        if (result.error) setMessage(result.error);
        else if (result.payment !== "pending") router.refresh();
        else if (manual) setMessage("Payment is still pending.");
      } catch {
        setMessage("Couldn’t check the payment. You can try again.");
      } finally {
        inFlight.current = false;
        setChecking(false);
      }
    },
    [reference, router],
  );

  useEffect(() => {
    // Check quickly for the first wallet response, then back off while pending.
    let delay = 6000;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      timer = setTimeout(async () => {
        if (document.visibilityState === "visible") await check(false);
        if (disposed) return;
        delay = Math.min(delay * 2, 30000);
        schedule();
      }, delay);
    }
    function onVisible() {
      if (document.visibilityState === "visible") void check(false);
    }
    schedule();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [check]);

  return (
    <div className="wallet-refresh">
      <button
        type="button"
        onClick={() => void check(true)}
        disabled={checking}
      >
        <RefreshCw size={14} aria-hidden="true" />
        {checking ? "Checking…" : "Check payment status"}
      </button>
      {message && <small role="status">{message}</small>}
    </div>
  );
}
