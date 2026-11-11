import type { Metadata } from "next";
import AccountView from "@/components/AccountView";
import { noIndex } from "@/lib/seo";

export const metadata: Metadata = { title: "My account", robots: noIndex };

export default function AccountPage() {
  return <AccountView />;
}
