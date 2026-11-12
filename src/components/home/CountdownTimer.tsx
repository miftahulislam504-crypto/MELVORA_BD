"use client";

import { useEffect, useState } from "react";
import { countdownParts } from "@/lib/home-content";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Days, hours, minutes and seconds left until `endsAt`. The server draws zeros; the real numbers appear as soon as the page
 * is in the browser, so what the server and the browser draw never disagree.
 */
export default function CountdownTimer({ endsAt }: { endsAt: string }) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const parts = now === null ? { days: 0, hours: 0, minutes: 0, seconds: 0, done: false } : countdownParts(endsAt, now);
  if (parts.done) return <p className="rounded-control bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-800">This deal has ended</p>;

  const units = [
    { label: "Days", value: parts.days },
    { label: "Hours", value: parts.hours },
    { label: "Mins", value: parts.minutes },
    { label: "Secs", value: parts.seconds },
  ];
  return (
    <div role="timer" aria-label={now === null ? "Time left" : `${parts.days} days ${parts.hours} hours ${parts.minutes} minutes left`} className="flex items-center gap-1.5 sm:gap-2">
      {units.map((unit, i) => (
        <div key={unit.label} className="flex items-center gap-1.5 sm:gap-2">
          <div className="flex w-12 flex-col items-center rounded-control bg-brand-700 py-1.5 text-white sm:w-14">
            <span className="font-display text-lg font-extrabold leading-none tabular-nums sm:text-xl">{pad(unit.value)}</span>
            <span className="mt-1 text-[10px] font-medium uppercase leading-none tracking-wide text-white/75">{unit.label}</span>
          </div>
          {i < units.length - 1 && <span aria-hidden="true" className="text-lg font-bold text-brand-700">:</span>}
        </div>
      ))}
    </div>
  );
}
