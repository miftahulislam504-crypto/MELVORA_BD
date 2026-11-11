"use client";

import { useEffect } from "react";
import { track, viewContentParams } from "@/lib/analytics";

/** Tells the pixel that a product page was viewed. Renders nothing. */
export default function ProductViewTracker({ id, name, price }: { id: string; name: string; price: number }) {
  useEffect(() => {
    track("ViewContent", viewContentParams({ id, name, price }));
  }, [id, name, price]);
  return null;
}
