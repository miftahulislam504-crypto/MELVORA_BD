import type { Metadata } from "next";
import PolicyPage, { ContactDetails } from "@/components/PolicyPage";
import { policyConfig } from "@/lib/policies";

export const metadata: Metadata = {
  title: "Refund policy",
  description: "When MIx Shop BD refunds money, how, and how long it takes.",
  alternates: { canonical: "/refund" },
};

export default function RefundPolicyPage() {
  const { refundDays } = policyConfig.returns;
  return (
    <PolicyPage title="Refund policy" path="/refund" intro="Most orders are paid in cash when they arrive, so there is usually nothing to refund. This page explains the cases where we do refund.">
      <h2>When we refund</h2>
      <ul>
        <li>You returned a product and we accepted the return under our <a href="/returns">return policy</a>, and you want a refund instead of a replacement (or no replacement is in stock).</li>
        <li>You paid, and we cancelled the order or could not deliver it, for example because the product ran out of stock or the price on the website was a mistake.</li>
      </ul>

      <h2>How much</h2>
      <ul>
        <li>The price you paid for the returned product.</li>
        <li>The delivery charge too, when the return is our mistake (wrong, damaged, faulty or not as described).</li>
        <li>If a returned product is not in the condition we sent it, we may refund only part of the price. We will tell you why.</li>
      </ul>

      <h2>How and when</h2>
      <p>We send the money by bKash, Nagad or bank transfer, to the account you tell us. We refund within {refundDays} working days after we receive and check the returned product, or, if nothing is being returned, after we confirm the problem.</p>

      <h2>Cash on delivery</h2>
      <p>You pay when the parcel arrives. If you cancel before it ships, or refuse a parcel that is wrong or damaged, you pay nothing.</p>

      <h2>Contact us</h2>
      <p>Questions about a refund? Write to us with your order number.</p>
      <ContactDetails />
    </PolicyPage>
  );
}
