import type { Metadata } from "next";
import AdminSocial from "@/components/AdminSocial";

export const metadata: Metadata = { title: "Social" };

export default function AdminSocialPage() {
  return <AdminSocial />;
}
