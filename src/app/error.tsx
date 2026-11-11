"use client";

import Link from "next/link";
import { pageWidth } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className={`${pageWidth} py-20 text-center`}>
      <h1 className="text-2xl font-extrabold text-ink">Something went wrong</h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted">Please try again. If it keeps happening, come back in a few minutes.</p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <button type="button" onClick={reset} className="btn btn-primary">Try again</button>
        <Link href="/" className="btn btn-outline">Go to home</Link>
      </div>
    </div>
  );
}
