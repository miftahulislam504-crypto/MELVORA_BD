"use client";

import { useEffect, useState } from "react";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Mode = "hidden" | "prompt" | "ios";

/**
 * "Install app" in the footer. Android and desktop Chrome give a real install prompt; iPhone Safari has none, so it gets
 * the two-step hint. Nothing shows once the shop already runs as an installed app.
 */
export default function InstallApp() {
  const [mode, setMode] = useState<Mode>("hidden");
  const [event, setEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;

    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    if (ios) setMode("ios");

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallPromptEvent);
      setMode("prompt");
    };
    const onInstalled = () => {
      setEvent(null);
      setMode("hidden");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (mode === "hidden") return null;

  if (mode === "ios") {
    return (
      <p className="mt-5 max-w-xs rounded-control border border-line bg-white p-3 text-xs text-muted">
        <span className="font-semibold text-ink">Install the app.</span> In Safari tap Share, then Add to Home Screen.
      </p>
    );
  }

  return (
    <button
      type="button"
      className="btn-primary mt-5 min-h-11 px-4 text-sm"
      onClick={async () => {
        if (!event) return;
        await event.prompt();
        await event.userChoice.catch(() => null);
        setEvent(null);
        setMode("hidden");
      }}
    >
      Install app
    </button>
  );
}
