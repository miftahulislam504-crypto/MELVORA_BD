import type { Metadata } from "next";
import PolicyPage, { ContactDetails } from "@/components/PolicyPage";
import { policyConfig } from "@/lib/policies";

export const metadata: Metadata = {
  title: "Return policy",
  description: "When and how you can return or exchange a product bought from MIx Shop BD.",
  alternates: { canonical: "/returns" },
};

export default function ReturnPolicyPage() {
  const { windowDays, changeOfMind } = policyConfig.returns;
  const days = `${windowDays} ${windowDays === 1 ? "day" : "days"}`;
  return (
    <PolicyPage title="Return policy" path="/returns" intro="If something is wrong with your order, we want to put it right. This page explains what you can return and how.">
      <h2>What you can return</h2>
      <p>Tell us within {days} after the parcel was delivered if:</p>
      <ul>
        <li>you received the wrong product, size, colour or quantity,</li>
        <li>the product arrived damaged or does not work, or</li>
        <li>the product is clearly different from its description on our website.</li>
      </ul>
      {changeOfMind ? (
        <p>We also accept a return if you simply changed your mind, within the same {days}, as long as the product is unused and complete. In that case you pay the delivery cost of sending it back.</p>
      ) : (
        <p>We cannot accept a return only because you changed your mind or no longer want the product.</p>
      )}
      <p>Colours can look a little different on different screens. A small difference like that is not a reason for return.</p>

      <h2>Condition of the product</h2>
      <ul>
        <li>Unused, unwashed and unaltered, with its tags and original packaging where it had them.</li>
        <li>Complete, with all parts and accessories that came with it.</li>
      </ul>
      <p>We cannot accept products that have been used, washed, altered or damaged after delivery, or opened products that cannot be resold for hygiene reasons, such as underwear or cosmetics. A product that arrived faulty is always covered.</p>

      <h2>How to return something</h2>
      <ul>
        <li>Contact us within {days} of delivery. Give your order number (it looks like MSB-1001), say what is wrong, and send clear photos of the product and the parcel.</li>
        <li>We will check your request and tell you whether we accept it and how to send the product back. Please do not send anything before we confirm.</li>
        <li>When we receive and check the product, we send a replacement if it is in stock, or refund you under our <a href="/refund">refund policy</a>.</li>
      </ul>

      <h2>Who pays for return delivery</h2>
      <p>If the mistake is ours (wrong, damaged, faulty or not as described), we pay for the return and for sending a replacement. {changeOfMind ? "For a change-of-mind return, you pay." : ""}</p>

      <h2>Cancelling before it ships</h2>
      <p>You can cancel an order that has not been shipped yet. Contact us as soon as possible with your order number. Since you pay on delivery, nothing is charged for a cancelled order.</p>

      <h2>Contact us</h2>
      <ContactDetails />
    </PolicyPage>
  );
}
