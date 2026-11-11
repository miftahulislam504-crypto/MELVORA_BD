import type { ReactNode } from "react";
import Link from "next/link";
import { contactLines, policyConfig, POLICY_PAGES } from "@/lib/policies";
import Breadcrumbs from "./Breadcrumbs";
import { pageWidth } from "./ui";

/** Shared frame for the Delivery, Returns, Refund, Privacy and Terms pages. The text itself lives in each page. */
export default function PolicyPage({ title, path, intro, children }: { title: string; path: string; intro: string; children: ReactNode }) {
  const others = POLICY_PAGES.filter((page) => page.href !== path);
  return (
    <div className={`${pageWidth} py-6 sm:py-10`}>
      <Breadcrumbs items={[{ label: title }]} />
      <h1 className="font-display text-3xl font-extrabold text-ink sm:text-4xl">{title}</h1>
      <p className="mt-2 text-sm text-muted">Last updated {formatDay(policyConfig.lastUpdated)}</p>
      <div className="policy mt-6">
        <p>{intro}</p>
        {children}
      </div>
      <nav aria-label="Other policies" className="mt-12 border-t border-line pt-6">
        <p className="text-sm font-semibold text-ink">Other policies</p>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {others.map((page) => (
            <li key={page.href}>
              <Link href={page.href} className="text-brand-700 underline underline-offset-2 hover:text-brand-800">{page.label}</Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

/** Contact details that are filled in config/policies.json. */
export function ContactDetails() {
  const lines = contactLines();
  if (lines.length === 0) return <p>Contact details will be added here before launch.</p>;
  return (
    <ul>
      {lines.map((line) => (
        <li key={line.label}>
          <strong>{line.label}:</strong>{" "}
          {line.href ? <a href={line.href} rel={line.href.startsWith("https://") ? "noopener noreferrer" : undefined}>{line.value}</a> : line.value}
        </li>
      ))}
    </ul>
  );
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-11-10" -> "10 November 2026" (no time zone maths: the text is a plain calendar date). */
export function formatDay(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return `${day} ${MONTHS[month - 1] ?? ""} ${year}`.trim();
}
