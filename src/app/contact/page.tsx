import type { Metadata } from "next";
import Link from "next/link";
import Breadcrumbs from "@/components/Breadcrumbs";
import { ContactDetails } from "@/components/PolicyPage";
import { pageWidth } from "@/components/ui";
import { siteConfig } from "@/lib/config";
import { POLICY_PAGES } from "@/lib/policies";

export const metadata: Metadata = {
  title: "Contact us",
  description: `How to reach ${siteConfig.name}: phone, WhatsApp, email and our Facebook page.`,
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <div className={`${pageWidth} py-6 sm:py-10`}>
      <Breadcrumbs items={[{ label: "Contact" }]} />
      <h1 className="font-display text-3xl font-extrabold text-ink sm:text-4xl">Contact us</h1>
      <div className="policy mt-6">
        <p>Questions about an order, a product or a return? Reach us here. Please have your order number ready.</p>
        <ContactDetails />
        <h2>Before you write</h2>
        <ul>
          <li>Where is my order? Use <Link href="/track">track order</Link> with your order number and phone number.</li>
          {POLICY_PAGES.slice(0, 3).map((page) => (
            <li key={page.href}><Link href={page.href}>{page.label}</Link></li>
          ))}
        </ul>
      </div>
    </div>
  );
}
