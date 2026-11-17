"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { splitHeadline, type HomeBanner } from "@/lib/home-content";
import { ArrowRightIcon, BoltIcon, ChevronLeftIcon, ChevronRightIcon } from "../icons";
import { pageWidth } from "../ui";

const AUTOPLAY_MS = 6000;

function Slide({ banner, first }: { banner: HomeBanner; first: boolean }) {
  const [before, accent, after] = splitHeadline(banner.title, banner.highlight);
  const Heading = first ? "h1" : "h2";
  return (
    <div className="relative isolate flex aspect-[16/10] w-full items-center overflow-hidden rounded-card bg-[linear-gradient(105deg,#000e38_0%,#001d6b_48%,#12318f_100%)] text-white sm:aspect-[2/1] md:aspect-auto md:h-[22rem] lg:h-[26rem]">
      {/* Soft light behind the picture and a faint ring, like a showroom stage. */}
      <div aria-hidden="true" className="absolute -right-10 top-1/2 -z-10 h-[130%] w-[62%] -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(47_107_255/0.5),rgb(47_107_255/0))]" />
      <div aria-hidden="true" className="absolute -right-24 -top-24 -z-10 h-72 w-72 rounded-full border border-white/10" />
      <div aria-hidden="true" className="absolute -bottom-32 right-1/3 -z-10 h-72 w-72 rounded-full border border-white/10" />

      <div className="relative z-10 w-[62%] py-4 pb-9 pl-4 pr-1 sm:w-[55%] sm:py-5 sm:pb-10 sm:pl-8 sm:pr-2 md:w-1/2 md:pb-12 md:pl-12 lg:pl-14">
        {banner.badge && (
          <span className="mb-2 hidden items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-semibold ring-1 ring-white/20 sm:inline-flex md:mb-3 md:py-1.5 md:text-sm">
            <BoltIcon width={15} height={15} className="text-amber-400" fill="currentColor" strokeWidth={0} />
            {banner.badge}
          </span>
        )}
        <Heading className="line-clamp-3 text-[1.45rem] font-extrabold leading-[1.15] sm:text-4xl md:text-[2.6rem] lg:text-[3.25rem]">
          {before}
          {accent && <span className="text-[#3b8bff]">{accent}</span>}
          {after}
        </Heading>
        {banner.subtitle && <p className="mt-1.5 line-clamp-2 text-xs leading-snug text-white/85 sm:mt-2 sm:text-sm md:mt-3 md:text-base lg:text-lg">{banner.subtitle}</p>}
        {(banner.ctaHref || banner.cta2Href) && (
          <div className="mt-3 flex flex-wrap items-center gap-3 sm:mt-4 md:mt-6">
            {banner.ctaHref && banner.ctaLabel && (
              <Link href={banner.ctaHref} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-brand-800 shadow-sm hover:bg-brand-50 sm:min-h-10 sm:gap-2 sm:px-5 sm:text-sm md:min-h-12 md:px-7">
                {banner.ctaLabel}
                <ArrowRightIcon width={16} height={16} />
              </Link>
            )}
            {banner.cta2Href && banner.cta2Label && (
              <Link href={banner.cta2Href} className="hidden min-h-10 items-center rounded-full border border-white/70 px-6 text-sm font-semibold text-white hover:bg-white/10 sm:inline-flex md:min-h-12">
                {banner.cta2Label}
              </Link>
            )}
          </div>
        )}
      </div>

      {banner.imageUrl && (
        <div className="absolute inset-y-0 right-0 w-[46%] sm:w-[48%] md:w-[50%]">
          {/* The stage under the picture. */}
          <div aria-hidden="true" className="absolute bottom-[9%] left-[8%] right-[4%] h-[14%] rounded-[50%] bg-brand-500/50 shadow-[0_0_40px_rgb(47_107_255/0.5)]" />
          <div aria-hidden="true" className="absolute bottom-[12%] left-[14%] right-[10%] h-[11%] rounded-[50%] bg-brand-400/60" />
          <Image src={banner.imageUrl} alt="" fill sizes="(min-width: 768px) 50vw, 46vw" priority={first} unoptimized className="object-contain object-[50%_55%] p-1.5 sm:p-3 md:p-5" />
        </div>
      )}
    </div>
  );
}

/**
 * The slider at the top of the home page, a wide banner (about 16:10 on a phone, 2:1 on a tablet, 22 to 26 rem tall on a desktop): swipe on a phone, arrows (desktop) and dots, and it moves by itself every few seconds
 * (stops while a finger or the mouse is on it, while the tab is hidden, and for people who asked for less motion).
 * The slides come from Admin > Homepage.
 */
export default function HeroSlider({ banners }: { banners: HomeBanner[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = banners.length;

  const goTo = useCallback((target: number) => {
    const el = track.current;
    if (!el) return;
    const next = (target + count) % count;
    el.scrollTo({ left: next * el.clientWidth, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [count]);

  useEffect(() => {
    if (count < 2 || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) goTo(index + 1);
    }, AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [count, paused, index, goTo]);

  function onScroll() {
    const el = track.current;
    if (!el || el.clientWidth === 0) return;
    setIndex(Math.min(count - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth))));
  }

  const arrow = "absolute top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-brand-900/45 text-white ring-1 ring-white/25 backdrop-blur-sm hover:bg-brand-900/70 md:flex md:opacity-0 md:transition-opacity md:group-hover:opacity-100 md:focus-visible:opacity-100";

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured offers"
      className={`${pageWidth} group pt-3 md:pt-5`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="relative">
        <div ref={track} onScroll={onScroll} className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth rounded-card [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {banners.map((banner, i) => (
            <div key={banner.id || "default"} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${count}`} className="w-full shrink-0 snap-center">
              <Slide banner={banner} first={i === 0} />
            </div>
          ))}
        </div>

        {count > 1 && (
          <>
            <button type="button" aria-label="Previous slide" onClick={() => goTo(index - 1)} className={`${arrow} md:left-4`}>
              <ChevronLeftIcon width={20} height={20} />
            </button>
            <button type="button" aria-label="Next slide" onClick={() => goTo(index + 1)} className={`${arrow} md:right-4`}>
              <ChevronRightIcon width={20} height={20} />
            </button>
            <div className="absolute inset-x-0 bottom-1 z-10 flex items-center justify-center gap-1.5 md:bottom-3" role="group" aria-label="Choose a slide">
              {banners.map((banner, i) => (
                <button
                  key={`dot-${banner.id || "default"}`}
                  type="button"
                  aria-label={`Go to slide ${i + 1}`}
                  aria-current={i === index ? "true" : undefined}
                  onClick={() => goTo(i)}
                  className="flex h-5 items-center px-0.5"
                >
                  <span className={`block h-1.5 rounded-full transition-all ${i === index ? "w-5 bg-white" : "w-1.5 bg-white/50"}`} />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
