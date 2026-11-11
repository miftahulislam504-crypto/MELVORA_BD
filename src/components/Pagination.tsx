import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "./icons";

interface PaginationProps {
  page: number;
  totalPages: number;
  /** Builds the link for a page number. */
  hrefFor: (page: number) => string;
}

export default function Pagination({ page, totalPages, hrefFor }: PaginationProps) {
  if (totalPages <= 1) return null;
  const linkClass = "btn btn-outline min-w-[7.5rem]";
  const disabledClass = "btn min-w-[7.5rem] cursor-not-allowed border-line text-muted opacity-60";
  return (
    <nav aria-label="Pagination" className="mt-8 flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} rel="prev" className={linkClass}>
          <ChevronLeftIcon width={16} height={16} /> Previous
        </Link>
      ) : (
        <span aria-disabled="true" className={disabledClass}>
          <ChevronLeftIcon width={16} height={16} /> Previous
        </span>
      )}
      <p className="text-sm text-muted">
        Page <span className="font-semibold text-ink">{page}</span> of {totalPages}
      </p>
      {page < totalPages ? (
        <Link href={hrefFor(page + 1)} rel="next" className={linkClass}>
          Next <ChevronRightIcon width={16} height={16} />
        </Link>
      ) : (
        <span aria-disabled="true" className={disabledClass}>
          Next <ChevronRightIcon width={16} height={16} />
        </span>
      )}
    </nav>
  );
}
