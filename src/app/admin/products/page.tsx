import type { Metadata } from "next";
import AdminProducts from "@/components/AdminProducts";
import { parseProductListQuery } from "@/lib/admin-products";

export const metadata: Metadata = { title: "Products" };

export default async function AdminProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { filter } = await searchParams;
  const initial = parseProductListQuery(new URLSearchParams({ filter: (Array.isArray(filter) ? filter[0] : filter) ?? "" })).filter;
  return <AdminProducts initialFilter={initial} />;
}
