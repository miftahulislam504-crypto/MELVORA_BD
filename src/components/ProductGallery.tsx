"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon, ImageIcon } from "./icons";

interface GalleryImage {
  id: number;
  url: string;
  thumb_url: string | null;
}

/** Large image with a thumbnail strip. Swipe on a phone, arrow buttons on desktop. */
export default function ProductGallery({ images, name }: { images: GalleryImage[]; name: string }) {
  const [index, setIndex] = useState(0);
  const touchStart = useRef<number | null>(null);

  if (images.length === 0) {
    return (
      <div className="flex aspect-square items-center justify-center rounded-card border border-line bg-surface text-line">
        <ImageIcon width={64} height={64} />
      </div>
    );
  }

  const count = images.length;
  const current = images[Math.min(index, count - 1)];
  const go = (step: number) => setIndex((i) => (i + step + count) % count);

  return (
    <div>
      <div
        className="relative aspect-square touch-pan-y overflow-hidden rounded-card border border-line bg-surface"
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
          className="object-cover"
        />
        {count > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous image" className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow-card hover:bg-white">
              <ChevronLeftIcon />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Next image" className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow-card hover:bg-white">
              <ChevronRightIcon />
            </button>
            <p className="absolute bottom-2 right-2 rounded-control bg-ink/70 px-2 py-0.5 text-xs font-medium text-white">
              {index + 1} / {count}
            </p>
          </>
        )}
      </div>

      {count > 1 && (
        <ul className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {images.map((image, i) => (
            <li key={image.id} className="shrink-0">
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Show image ${i + 1}`}
                aria-current={i === index}
                className={`relative block h-16 w-16 overflow-hidden rounded-control border-2 bg-surface ${i === index ? "border-brand-700" : "border-transparent hover:border-line"}`}
              >
                <Image src={image.thumb_url ?? image.url} alt="" fill sizes="64px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
