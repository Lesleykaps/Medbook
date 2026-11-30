"use client";

import { useSyncExternalStore } from "react";
import { Notice } from "./foundations";

function subscribe(update: () => void) {
  window.addEventListener("online", update);
  window.addEventListener("offline", update);
  return () => {
    window.removeEventListener("online", update);
    window.removeEventListener("offline", update);
  };
}

export function OfflineNotice() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <div className="offline-banner">
      <Notice tone="warning" title="You’re offline">
        Reconnect to book or change an appointment. Check My appointments to see
        whether a recent request went through.
      </Notice>
    </div>
  );
}
