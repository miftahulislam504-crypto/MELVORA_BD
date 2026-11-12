import { useSyncExternalStore } from "react";
import { parseWishlist, serializeWishlist, toggleId } from "./wishlist";

/** The wishlist lives in the browser's localStorage (same approach as the cart): no account needed, shared between tabs. */

const STORAGE_KEY = "msb-wishlist-v1";
const listeners = new Set<() => void>();

let cachedRaw: string | null | undefined; // undefined = not read yet
let cachedIds: string[] = [];
let memoryOnly = false;

function read(): string[] {
  if (typeof window === "undefined" || memoryOnly) return cachedIds;
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    memoryOnly = true;
    return cachedIds;
  }
  // The same array is returned until the stored text changes, as useSyncExternalStore requires.
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedIds = parseWishlist(raw);
  }
  return cachedIds;
}

function commit(ids: string[]): void {
  cachedIds = ids;
  if (!memoryOnly) {
    try {
      const raw = serializeWishlist(ids);
      window.localStorage.setItem(STORAGE_KEY, raw);
      cachedRaw = raw;
    } catch {
      memoryOnly = true;
    }
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The saved product ids, or null until the browser has been read. */
export function useWishlistIds(): string[] | null {
  return useSyncExternalStore<string[] | null>(subscribe, read, () => null);
}

export const wishlist = {
  toggle(productId: string): void {
    commit(toggleId(read(), productId));
  },
  remove(productId: string): void {
    commit(read().filter((id) => id !== productId.toLowerCase()));
  },
};
