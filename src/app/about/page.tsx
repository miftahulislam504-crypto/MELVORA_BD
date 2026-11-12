import type { Metadata } from "next";
import Link from "next/link";
import Breadcrumbs from "@/components/Breadcrumbs";
import { ContactDetails } from "@/components/PolicyPage";
import { pageWidth } from "@/components/ui";
import { siteConfig } from "@/lib/config";

export const metadata: Metadata = {
  title: "About us",
  description: siteConfig.description,
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <div className={`${pageWidth} py-6 sm:py-10`}>
      <Breadcrumbs items={[{ label: "About" }]} />
      <h1 className="font-display text-3xl font-extrabold text-ink sm:text-4xl">About {siteConfig.name}</h1>
      <div className="policy mt-6">
        <p>{siteConfig.description}</p>
        <h2>How ordering works</h2>
        <ul>
          <li>Pick your products and options, then check out as a guest or with an account.</li>
          <li>You pay cash on delivery. We do not ask for any money in advance.</li>
          <li>We deliver to all 64 districts of Bangladesh. See the <Link href="/delivery">delivery policy</Link> for charges and times.</li>
          <li>You can follow your order any time on the <Link href="/track">track order</Link> page.</li>
        </ul>
        <h2>Returns and refunds</h2>
        <p>Read our <Link href="/returns">return policy</Link> and <Link href="/refund">refund policy</Link> before you order.</p>
        <h2>Contact us</h2>
        <ContactDetails />
      </div>
    </div>
  );
}
