import type { Metadata } from "next";
import OrderSuccess from "@/components/OrderSuccess";
import { noIndex } from "@/lib/seo";

export const metadata: Metadata = { title: "Order received", robots: noIndex };

export default function OrderSuccessPage() {
  return <OrderSuccess />;
}
