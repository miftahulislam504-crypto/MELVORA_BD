"use client";

import { useEffect, useRef, useState } from "react";

/** Copies text to the clipboard. Works on phones and over plain http, where the modern clipboard API may be missing. */
export default function CopyButton({ text, label = "Copy", className = "" }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function copy() {
    let done = false;
    try {
      await navigator.clipboard.writeText(text);
      done = true;
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        done = document.execCommand("copy");
      } catch {
        done = false;
      }
      document.body.removeChild(area);
    }
    setCopied(done);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1800);
  }

  return (
    <button type="button" onClick={copy} className={`inline-flex min-h-9 items-center rounded-control border border-line px-3 text-sm font-semibold text-brand-700 hover:bg-surface ${className}`}>
      {copied ? "Copied" : label}
    </button>
  );
}
