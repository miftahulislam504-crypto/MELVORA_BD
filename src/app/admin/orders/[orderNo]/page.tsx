import type { Metadata } from "next";
import AdminOrderDetail from "@/components/AdminOrderDetail";
import { normalizeOrderNo } from "@/lib/order-view";

export const metadata: Metadata = { title: "Order" };

export default async function AdminOrderPage({ params }: { params: Promise<{ orderNo: string }> }) {
  const raw = (await params).orderNo;
  // A mistyped number still opens the screen, which then says the order was not found.
  return <AdminOrderDetail orderNo={normalizeOrderNo(raw) ?? raw.slice(0, 30)} />;
}
