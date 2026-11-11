import { pageWidth } from "./ui";

/** Placeholder shown while a product list loads on a slow connection. */
export default function ListingSkeleton() {
  return (
    <div className={`${pageWidth} py-8`} aria-busy="true" aria-label="Loading">
      <div className="skeleton h-8 w-48" />
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="overflow-hidden rounded-card border border-line">
            <div className="skeleton aspect-square rounded-none" />
            <div className="space-y-2 p-3">
              <div className="skeleton h-4 w-full" />
              <div className="skeleton h-4 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
