"use client";

import { useEffect } from "react";

/** Registers the service worker (public/sw.js). Production only, so `next dev` is never held back by a stale worker. */
export default function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Not installable here (private mode, blocked): the shop works the same without it.
    });
  }, []);
  return null;
}
