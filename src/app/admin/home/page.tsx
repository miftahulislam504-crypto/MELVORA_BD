import type { Metadata } from "next";
import AdminHome from "@/components/AdminHome";

export const metadata: Metadata = { title: "Homepage" };

export default function AdminHomePage() {
  return <AdminHome />;
}
