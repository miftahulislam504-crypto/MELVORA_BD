import type { Metadata } from "next";
import AdminAi from "@/components/AdminAi";

export const metadata: Metadata = { title: "AI" };

export default function AdminAiPage() {
  return <AdminAi />;
}
