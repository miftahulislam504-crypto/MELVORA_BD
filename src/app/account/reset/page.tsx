import type { Metadata } from "next";
import ResetPassword from "@/components/ResetPassword";
import { noIndex } from "@/lib/seo";

export const metadata: Metadata = { title: "Choose a new password", robots: noIndex };

export default function ResetPage() {
  return <ResetPassword />;
}
