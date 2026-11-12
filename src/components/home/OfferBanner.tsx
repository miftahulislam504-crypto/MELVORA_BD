import Image from "next/image";
import Link from "next/link";
import type { OfferContent } from "@/lib/home-content";
import { ArrowRightIcon } from "../icons";

/** A gift box drawn in code, shown when the admin has not uploaded a picture for the offer. */
function GiftArt() {
  return (
    <svg viewBox="0 0 220 200" aria-hidden="true" className="h-full w-full">
      <defs>
        <linearGradient id="gift-box" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3f6fe8" />
          <stop offset="1" stopColor="#1b3fc4" />
        </linearGradient>
        <linearGradient id="gift-lid" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5b8cff" />
          <stop offset="1" stopColor="#2d56d8" />
        </linearGradient>
        <linearGradient id="gift-ribbon" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8fb3ff" />
          <stop offset="1" stopColor="#4f7df0" />
        </linearGradient>
      </defs>
      <ellipse cx="112" cy="186" rx="86" ry="10" fill="#000e38" opacity="0.35" />
      <rect x="44" y="92" width="136" height="90" rx="8" fill="url(#gift-box)" />
      <rect x="34" y="68" width="156" height="34" rx="8" fill="url(#gift-lid)" />
      <rect x="100" y="68" width="24" height="114" fill="url(#gift-ribbon)" />
      <path d="M112 68C98 36 66 30 66 50c0 14 24 18 46 18zM112 68c14-32 46-38 46-18 0 14-24 18-46 18z" fill="url(#gift-ribbon)" stroke="#2d56d8" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="112" cy="68" r="9" fill="#a9c4ff" />
      <g transform="rotate(14 178 40)">
        <path d="M156 20h38l12 14v26a6 6 0 0 1-6 6h-38a6 6 0 0 1-6-6V26a6 6 0 0 1 6-6z" fill="#2f6bff" stroke="#8fb3ff" strokeWidth="2" />
        <circle cx="168" cy="33" r="3" fill="#001d6b" />
        <path d="M170 58l22-22" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
        <circle cx="173" cy="40" r="4" fill="none" stroke="#fff" strokeWidth="3" />
        <circle cx="189" cy="54" r="4" fill="none" stroke="#fff" strokeWidth="3" />
      </g>
      <path d="M26 30l4 9 9 4-9 4-4 9-4-9-9-4 9-4z" fill="#8fb3ff" opacity="0.8" />
    </svg>
  );
}

/** The wide navy "Special Offer" banner. Text, button and picture come from Admin > Homepage. */
export default function OfferBanner({ offer }: { offer: OfferContent }) {
  if (!offer.enabled) return null;
  return (
    <section aria-label={offer.label} className="relative isolate overflow-hidden rounded-card bg-[linear-gradient(100deg,#000e38_0%,#001d6b_55%,#12318f_100%)] text-white">
      <div aria-hidden="true" className="absolute -right-16 top-1/2 -z-10 h-80 w-80 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(47_107_255/0.45),rgb(47_107_255/0))]" />
      <div aria-hidden="true" className="absolute -right-10 -top-24 -z-10 h-64 w-64 rounded-full border border-white/10" />
      <div className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 md:grid-cols-[auto_1fr_auto] md:gap-10 md:px-10 md:py-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold md:text-base">{offer.label}</p>
          <p className="font-display text-lg font-extrabold leading-tight md:mt-0.5 md:text-3xl">{offer.title}</p>
          {offer.text && <p className="mt-0.5 line-clamp-1 text-[11px] text-white/85 md:text-sm">{offer.text}</p>}
          <Link href={offer.ctaHref} className="mt-2 inline-flex min-h-8 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-brand-800 shadow-sm hover:bg-brand-50 md:hidden">
            {offer.ctaLabel}
            <ArrowRightIcon width={14} height={14} />
          </Link>
        </div>
        <div className="hidden md:flex md:justify-start">
          <Link href={offer.ctaHref} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white px-6 text-sm font-semibold text-brand-800 shadow-sm hover:bg-brand-50">
            {offer.ctaLabel}
            <ArrowRightIcon width={18} height={18} />
          </Link>
        </div>
        <div className="relative h-[4.5rem] w-[4.5rem] md:-my-3 md:h-24 md:w-36">
          {offer.imageUrl ? <Image src={offer.imageUrl} alt="" fill sizes="208px" unoptimized className="object-contain" /> : <GiftArt />}
        </div>
      </div>
    </section>
  );
}
