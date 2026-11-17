"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GroupSibling } from "@/lib/catalog";
import { CloseIcon, ImageIcon } from "./icons";

/** Designs shown in the row before the "More" button. */
const VISIBLE = 2;

function Picture({ item, sizes, dim }: { item: GroupSibling; sizes: string; dim: boolean }) {
  return item.thumbnail_url ? (
    <Image src={item.thumbnail_url} alt="" fill sizes={sizes} className={`object-cover ${dim ? "opacity-50" : ""}`} />
  ) : (
    <span className="flex h-full items-center justify-center text-line">
      <ImageIcon width={24} height={24} />
    </span>
  );
}

/**
 * The other designs, colours or models of the same product (look-alike products the shop shows as one card).
 * The row shows two designs (the one you are looking at and the next) and a "More" button that opens a popup with all of them,
 * so a product with 40 designs never makes the page wider than the screen.
 * Every picture opens that design's own product page, so its photos, stock and order details stay exactly its own.
 */
export default function ProductGroupPicker({ siblings, currentId }: { siblings: GroupSibling[]; currentId: string }) {
  const [open, setOpen] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const currentItem = useRef<HTMLLIElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    closeButton.current?.focus({ preventScroll: true });
    currentItem.current?.scrollIntoView({ block: "center" });
    const opener = moreButton.current;
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKey);
      opener?.focus({ preventScroll: true });
    };
  }, [open]);

  if (siblings.length < 2) return null;

  const currentIndex = Math.max(0, siblings.findIndex((item) => item.id === currentId));
  const nextIndex = (currentIndex + 1) % siblings.length;
  const shown = [currentIndex, nextIndex].slice(0, VISIBLE);
  const hiddenCount = siblings.length - shown.length;

  return (
    <section aria-labelledby="designs-heading" className="mt-5">
      <h2 id="designs-heading" className="text-sm font-bold text-ink">
        Choose a design <span className="font-medium text-muted">({siblings.length} available)</span>
      </h2>

      <ul className="mt-2.5 flex items-center gap-2.5">
        {shown.map((index) => {
          const item = siblings[index];
          const current = item.id === currentId;
          return (
            <li key={item.id} className="shrink-0">
              <Link
                href={`/product/${item.slug}`}
                aria-label={`Design ${index + 1}: ${item.name}${item.in_stock ? "" : " (out of stock)"}`}
                aria-current={current ? "true" : undefined}
                className={`relative block h-16 w-16 overflow-hidden rounded-xl bg-white ring-2 transition-shadow sm:h-[4.5rem] sm:w-[4.5rem] ${current ? "ring-brand-700" : "ring-line hover:ring-brand-300"}`}
              >
                <Picture item={item} sizes="72px" dim={!item.in_stock} />
                <span className="absolute bottom-0 left-0 rounded-tr-md bg-ink/70 px-1.5 text-[10px] font-semibold leading-4 text-white">{index + 1}</span>
              </Link>
            </li>
          );
        })}

        {hiddenCount > 0 && (
          <li className="shrink-0">
            <button
              ref={moreButton}
              type="button"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              aria-label={`See all ${siblings.length} designs`}
              className="flex h-16 w-16 flex-col items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-2 ring-brand-100 transition-colors hover:bg-brand-100 sm:h-[4.5rem] sm:w-[4.5rem]"
            >
              <span className="text-base font-extrabold leading-none">+{hiddenCount}</span>
              <span className="mt-1 text-xs font-semibold leading-none">More</span>
            </button>
          </li>
        )}
      </ul>

      {open && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="designs-dialog-title">
          <button type="button" aria-label="Close" tabIndex={-1} onClick={close} className="absolute inset-0 cursor-default bg-ink/55" />
          <div className="relative flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-pop sm:max-w-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
              <h2 id="designs-dialog-title" className="text-base font-extrabold text-ink">
                All designs <span className="font-medium text-muted">({siblings.length})</span>
              </h2>
              <button ref={closeButton} type="button" onClick={close} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-full text-ink hover:bg-surface">
                <CloseIcon width={22} height={22} />
              </button>
            </div>

            <ul className="grid grid-cols-3 gap-3 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:grid-cols-4 sm:p-5">
              {siblings.map((item, index) => {
                const current = item.id === currentId;
                return (
                  <li key={item.id} ref={current ? currentItem : undefined}>
                    <Link
                      href={`/product/${item.slug}`}
                      onClick={close}
                      aria-label={`Design ${index + 1}: ${item.name}${item.in_stock ? "" : " (out of stock)"}`}
                      aria-current={current ? "true" : undefined}
                      className={`relative block aspect-square overflow-hidden rounded-xl bg-white ring-2 transition-shadow ${current ? "ring-brand-700" : "ring-line hover:ring-brand-300"}`}
                    >
                      <Picture item={item} sizes="(min-width: 640px) 150px, 30vw" dim={!item.in_stock} />
                      <span className="absolute bottom-0 left-0 rounded-tr-md bg-ink/70 px-1.5 text-[10px] font-semibold leading-4 text-white">{index + 1}</span>
                      {current ? (
                        <span className="absolute right-1 top-1 rounded-full bg-brand-700 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">Viewing</span>
                      ) : (
                        !item.in_stock && <span className="absolute right-1 top-1 rounded-full bg-ink/80 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">Sold out</span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
