import { useEffect, useState } from "react";
import type { CartLine } from "./cart";
import type { ResolvedLine } from "./cart-resolve";

export type CartCheckStatus = "loading" | "ready" | "error";

/**
 * Asks the server for the current name, price and availability of the cart's items.
 * It asks again when the set of items changes (or on refresh), not when only a quantity changes.
 * The previous answer stays on screen while a new one loads.
 */
export function useResolvedCart(lines: CartLine[] | null) {
  const [byKey, setByKey] = useState<Map<string, ResolvedLine>>(() => new Map());
  const [status, setStatus] = useState<CartCheckStatus>("loading");
  const [attempt, setAttempt] = useState(0);

  const signature = lines
    ? JSON.stringify(
        lines
          .map((l) => ({ productId: l.productId, variantIds: l.variantIds }))
          .sort((a, b) => (a.productId + a.variantIds.join()).localeCompare(b.productId + b.variantIds.join())),
      )
    : null;

  useEffect(() => {
    if (signature === null) return;
    const items = (JSON.parse(signature) as { productId: string; variantIds: number[] }[]).map((i) => ({ ...i, quantity: 1 }));
    if (items.length === 0) {
      setStatus("ready");
      return;
    }
    const controller = new AbortController();
    (async () => {
      try {
        const response = await fetch("/api/cart/validate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }), signal: controller.signal });
        const data = (await response.json()) as { ok?: boolean; lines?: ResolvedLine[] };
        if (!response.ok || !data.ok || !Array.isArray(data.lines)) throw new Error("bad response");
        setByKey(new Map(data.lines.map((l) => [l.key, l])));
        setStatus("ready");
      } catch {
        if (!controller.signal.aborted) setStatus("error");
      }
    })();
    return () => controller.abort();
  }, [signature, attempt]);

  return {
    status,
    byKey,
    refresh: () => {
      setStatus("loading");
      setAttempt((a) => a + 1);
    },
  };
}
