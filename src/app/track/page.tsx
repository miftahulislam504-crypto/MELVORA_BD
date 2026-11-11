import type { Metadata } from "next";
import TrackOrder from "@/components/TrackOrder";
import { normalizeOrderNo } from "@/lib/order-view";
import { noIndex } from "@/lib/seo";

export const metadata: Metadata = { title: "Track your order", robots: noIndex };

export default async function TrackPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { order } = await searchParams;
  const initialOrderNo = normalizeOrderNo(Array.isArray(order) ? order[0] : order) ?? "";
  return <TrackOrder initialOrderNo={initialOrderNo} />;
}
