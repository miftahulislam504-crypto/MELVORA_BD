import Link from "next/link";
import { pageWidth } from "@/components/ui";

export default function NotFound() {
  return (
    <div className={`${pageWidth} py-20 text-center`}>
      <p className="font-display text-6xl font-extrabold text-brand-700">404</p>
      <h1 className="mt-4 text-2xl font-extrabold text-ink">We could not find that page</h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted">The link may be old, or the product may no longer be available.</p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <Link href="/shop" className="btn btn-primary">Browse all products</Link>
        <Link href="/" className="btn btn-outline">Go to home</Link>
      </div>
    </div>
  );
}
