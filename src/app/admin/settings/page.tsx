import type { Metadata } from "next";
import AdminSettings from "@/components/AdminSettings";

export const metadata: Metadata = { title: "Settings" };

export default function AdminSettingsPage() {
  return <AdminSettings />;
}
