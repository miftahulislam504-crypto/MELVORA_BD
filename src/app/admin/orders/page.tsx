import type { Metadata } from "next";
import AdminOrders from "@/components/AdminOrders";
import { parseOrderListQuery } from "@/lib/admin-orders";

export const metadata: Metadata = { title: "Orders" };

export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { filter } = await searchParams;
  const initial = parseOrderListQuery(new URLSearchParams({ filter: (Array.isArray(filter) ? filter[0] : filter) ?? "" })).filter;
  return <AdminOrders initialFilter={initial} />;
}
