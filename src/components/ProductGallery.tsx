"use client";

import Image from "next/image";
import { useRef, useState, type ReactNode } from "react";
import { ChevronLeftIcon, ChevronRightIcon, ImageIcon } from "./icons";

interface GalleryImage {
  id: number;
  url: string;
  thumb_url: string | null;
}

/**
 * Large picture on a soft stage with a thumbnail strip underneath. Swipe on a phone, arrows and a gentle zoom on a desktop.
 * `overlay` (the discount badge, the wishlist heart) is drawn on top of the picture.
 */
export default function ProductGallery({ images, name, overlay }: { images: GalleryImage[]; name: string; overlay?: ReactNode }) {
  const [index, setIndex] = useState(0);
  const touchStart = useRef<number | null>(null);

  if (images.length === 0) {
    return (
      <div className="relative flex aspect-square items-center justify-center rounded-card border border-line bg-gradient-to-b from-brand-50 to-white text-brand-200">
        <ImageIcon width={64} height={64} />
        {overlay}
      </div>
    );
  }

  const count = images.length;
  const current = images[Math.min(index, count - 1)];
  const go = (step: number) => setIndex((i) => (i + step + count) % count);

  return (
    <div className="select-none">
      <div
        className="group relative aspect-square touch-pan-y overflow-hidden rounded-card border border-line bg-gradient-to-b from-brand-50/70 to-white shadow-sm"
        onTouchStart={(e) => {
          touchStart.current = e.touches[0].clientX;
        }}
        onTouchEnd={(e) => {
          if (touchStart.current === null || count < 2) return;
          const delta = e.changedTouches[0].clientX - touchStart.current;
          touchStart.current = null;
          if (Math.abs(delta) > 40) go(delta < 0 ? 1 : -1);
        }}
      >
        <Image
          key={current.id}
          src={current.url}
          alt={`${name} (image ${index + 1} of ${count})`}
          fill
          sizes="(min-width: 1024px) 50vw, 100vw"
          priority
          className="object-cover transition-transform duration-500 md:group-hover:scale-105"
        />
        {overlay}
        {count > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous image" className="absolute left-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-ink opacity-0 shadow-card ring-1 ring-black/5 transition-opacity hover:bg-white group-hover:opacity-100 focus-visible:opacity-100 md:flex">
              <ChevronLeftIcon />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Next image" className="absolute right-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-ink opacity-0 shadow-card ring-1 ring-black/5 transition-opacity hover:bg-white group-hover:opacity-100 focus-visible:opacity-100 md:flex">
              <ChevronRightIcon />
            </button>
            {/* Dots on a phone (swipe), a counter on a desktop. */}
            <div aria-hidden="true" className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5 md:hidden">
              {images.map((image, i) => (
                <span key={image.id} className={`h-1.5 rounded-full transition-all ${i === index ? "w-5 bg-brand-700" : "w-1.5 bg-brand-700/30"}`} />
              ))}
            </div>
            <p className="absolute bottom-3 right-3 hidden rounded-full bg-ink/70 px-2.5 py-1 text-xs font-medium text-white backdrop-blur md:block">
              {index + 1} / {count}
            </p>
          </>
        )}
      </div>

      {count > 1 && (
        <ul className="mt-3 flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {images.map((image, i) => (
            <li key={image.id} className="shrink-0">
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Show image ${i + 1}`}
                aria-current={i === index}
                className={`relative block h-16 w-16 overflow-hidden rounded-xl border-2 bg-surface transition-all sm:h-[4.5rem] sm:w-[4.5rem] ${i === index ? "border-brand-700 shadow-sm" : "border-transparent opacity-70 hover:border-line hover:opacity-100"}`}
              >
                <Image src={image.thumb_url ?? image.url} alt="" fill sizes="72px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
