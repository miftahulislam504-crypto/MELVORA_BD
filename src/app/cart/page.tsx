import type { Metadata } from "next";
import CartView from "@/components/CartView";
import { noIndex } from "@/lib/seo";

export const metadata: Metadata = { title: "Your cart", robots: noIndex };

export default function CartPage() {
  return <CartView />;
}
