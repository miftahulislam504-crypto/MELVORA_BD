import type { Metadata } from "next";
import PolicyPage, { ContactDetails } from "@/components/PolicyPage";
import { siteConfig } from "@/lib/config";

export const metadata: Metadata = {
  title: "Terms of service",
  description: "The terms for using the MIx Shop BD website and placing orders.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <PolicyPage title="Terms of service" path="/terms" intro={`These terms apply when you use the ${siteConfig.name} website or place an order with us. By placing an order you agree to them.`}>
      <h2>Orders</h2>
      <ul>
        <li>An order you place is a request to buy. We accept it when we confirm it or ship it.</li>
        <li>We may refuse or cancel an order, for example when a product is out of stock, a price was shown by mistake, we cannot reach you, or the order looks fake or abusive. If we cancel an order you already paid for, we refund you.</li>
        <li>Please give correct details. You are responsible for the name, mobile number and address you enter.</li>
      </ul>

      <h2>Prices and payment</h2>
      <ul>
        <li>Prices are in Bangladeshi taka (BDT). The price you pay is the price shown when you place the order, plus the delivery charge shown at checkout.</li>
        <li>You pay cash on delivery. See our <a href="/delivery">delivery policy</a>.</li>
        <li>Prices and availability can change at any time before you order.</li>
      </ul>

      <h2>Returns and refunds</h2>
      <p>Our <a href="/returns">return policy</a> and <a href="/refund">refund policy</a> are part of these terms.</p>

      <h2>Your account</h2>
      <p>An account is optional. Keep your password private. You are responsible for what happens under your account. We may close an account that is used to abuse the shop.</p>

      <h2>Using the website</h2>
      <p>Do not place fake orders, try to reach other people&rsquo;s orders or accounts, overload the website, or copy it by automated means. To protect customers, the website limits how many requests can be made in a short time.</p>

      <h2>Product information</h2>
      <p>We try to show products accurately, but pictures, colours and descriptions can differ a little from the real product.</p>

      <h2>Our responsibility</h2>
      <p>We are responsible for the products we sell being as described and arriving to you. As far as the law allows, we are not responsible for indirect losses, such as lost profit or lost time. Nothing in these terms takes away rights you have under the law of Bangladesh.</p>

      <h2>Ownership of content</h2>
      <p>The website&rsquo;s design, text and logo belong to {siteConfig.name}. Product pictures and descriptions may come from our suppliers. Please do not copy them for commercial use.</p>

      <h2>Law</h2>
      <p>These terms are governed by the law of Bangladesh.</p>

      <h2>Changes</h2>
      <p>We may update these terms. The date at the top shows the latest version. An order is governed by the terms that applied when it was placed.</p>

      <h2>Contact us</h2>
      <ContactDetails />
    </PolicyPage>
  );
}
