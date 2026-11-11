import { useSyncExternalStore } from "react";
import { addLine, removeLine, serializeCart, setQuantity, parseStoredCart, type AddOutcome, type CartLine } from "./cart";

/**
 * The cart lives in the browser's localStorage, so it survives reloads and works without an account.
 * Components read it with useCartLines(); every change is shared with all open components and with other tabs.
 */

const STORAGE_KEY = "msb-cart-v1";
const listeners = new Set<() => void>();

let cachedRaw: string | null | undefined; // undefined = not read yet
let cachedLines: CartLine[] = [];
// Some private browsing modes refuse to store anything. Then the cart lives in memory for this tab only.
let memoryOnly = false;

function read(): CartLine[] {
  if (typeof window === "undefined" || memoryOnly) return cachedLines;
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    memoryOnly = true;
    return cachedLines;
  }
  // The same array is returned until the stored text changes, as useSyncExternalStore requires.
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedLines = parseStoredCart(raw);
  }
  return cachedLines;
}

function commit(lines: CartLine[]): void {
  cachedLines = lines;
  if (!memoryOnly) {
    try {
      const raw = serializeCart(lines);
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
  // Another tab changed the cart.
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The cart lines, or null until the browser has been read (so a page can tell "empty" from "not loaded yet"). */
export function useCartLines(): CartLine[] | null {
  return useSyncExternalStore<CartLine[] | null>(subscribe, read, () => null);
}

export const cart = {
  add(item: { productId: string; variantIds: number[]; quantity: number }): AddOutcome {
    const { lines, outcome } = addLine(read(), item);
    if (outcome !== "full") commit(lines);
    return outcome;
  },
  setQuantity(key: string, quantity: number): void {
    commit(setQuantity(read(), key, quantity));
  },
  remove(key: string): void {
    commit(removeLine(read(), key));
  },
  clear(): void {
    commit([]);
  },
};
