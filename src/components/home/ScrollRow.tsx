"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "../icons";

/**
 * A row that scrolls sideways (touch, trackpad or the two arrow buttons). The arrows only show from the tablet size up
 * and only while there is more to scroll in that direction. The list itself is styled by the caller (`listClass`),
 * so on a phone the same list can be a plain grid.
 */
export default function ScrollRow({ children, listClass, label }: { children: ReactNode; listClass: string; label: string }) {
  const list = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = list.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    measure();
    const el = list.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  const scroll = (direction: 1 | -1) => list.current?.scrollBy({ left: direction * Math.max(200, list.current.clientWidth * 0.85), behavior: "smooth" });
  const arrow = "absolute top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-white text-ink shadow-card transition-opacity hover:bg-brand-50 md:flex";

  return (
    <div className="relative">
      <ul ref={list} onScroll={measure} aria-label={label} className={listClass}>
        {children}
      </ul>
      <button type="button" aria-label={`Scroll ${label} left`} onClick={() => scroll(-1)} tabIndex={edge.start ? -1 : 0} className={`${arrow} -left-3 lg:-left-5 ${edge.start ? "pointer-events-none !hidden" : ""}`}>
        <ChevronLeftIcon width={22} height={22} />
      </button>
      <button type="button" aria-label={`Scroll ${label} right`} onClick={() => scroll(1)} tabIndex={edge.end ? -1 : 0} className={`${arrow} -right-3 lg:-right-5 ${edge.end ? "pointer-events-none !hidden" : ""}`}>
        <ChevronRightIcon width={22} height={22} />
      </button>
    </div>
  );
}
