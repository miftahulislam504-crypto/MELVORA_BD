import { StarIcon } from "./icons";

/** 1234 -> "1.2k+", 12000 -> "12k+", 950 -> "950". */
export function compactCount(count: number): string {
  if (count < 1000) return String(count);
  const thousands = count / 1000;
  return `${thousands < 10 ? Math.floor(thousands * 10) / 10 : Math.floor(thousands)}k+`;
}

/** Star, average and number of ratings. Renders nothing unless an admin has set both numbers. */
export default function RatingStars({ average, count }: { average: number | null | undefined; count: number | null | undefined }) {
  if (average === null || average === undefined || !count || count < 1 || !(average > 0)) return null;
  return (
    <p className="flex items-center gap-1 text-xs text-muted" aria-label={`Rated ${average.toFixed(1)} out of 5 by ${count} ${count === 1 ? "customer" : "customers"}`}>
      <StarIcon width={14} height={14} className="text-amber-500" />
      <span className="font-semibold text-ink">{average.toFixed(1)}</span>
      <span>({compactCount(count)})</span>
    </p>
  );
}
