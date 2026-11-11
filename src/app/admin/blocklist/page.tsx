import type { Metadata } from "next";
import AdminBlocklist from "@/components/AdminBlocklist";

export const metadata: Metadata = { title: "Blocklist" };

export default function AdminBlocklistPage() {
  return <AdminBlocklist />;
}
