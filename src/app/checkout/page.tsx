import type { Metadata } from "next";
import CheckoutForm from "@/components/CheckoutForm";
import { noIndex } from "@/lib/seo";

export const metadata: Metadata = { title: "Checkout", robots: noIndex };

export default function CheckoutPage() {
  return <CheckoutForm />;
}
