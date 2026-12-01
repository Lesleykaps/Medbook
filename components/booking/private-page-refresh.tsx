"use client";
import { useEffect } from "react";
export function PrivatePageRefresh() {
  useEffect(() => {
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);
  return null;
}
