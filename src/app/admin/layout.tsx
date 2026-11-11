import type { Metadata } from "next";
import AdminShell from "@/components/AdminShell";
import { noIndex } from "@/lib/seo";

export const metadata: Metadata = { title: { default: "Admin", template: "%s | Admin" }, robots: noIndex };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
