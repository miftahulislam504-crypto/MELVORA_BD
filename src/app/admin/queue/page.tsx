import type { Metadata } from "next";
import AdminQueue from "@/components/AdminQueue";

export const metadata: Metadata = { title: "Supplier queue" };

export default function AdminQueuePage() {
  return <AdminQueue />;
}
