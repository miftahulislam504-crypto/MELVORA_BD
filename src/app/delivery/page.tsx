import type { Metadata } from "next";
import PolicyPage, { ContactDetails } from "@/components/PolicyPage";
import { formatPrice } from "@/lib/format";
import { policyConfig } from "@/lib/policies";
import { shippingConfig } from "@/lib/shipping";

export const metadata: Metadata = {
  title: "Delivery policy",
  description: "Delivery areas, charges, time and payment for orders from MIx Shop BD.",
  alternates: { canonical: "/delivery" },
};

export default function DeliveryPolicyPage() {
  const { delivery } = policyConfig;
  const inside = shippingConfig.insideDhakaDistricts.join(", ");
  return (
    <PolicyPage title="Delivery policy" path="/delivery" intro="This page explains where we deliver, what delivery costs, how long it takes and how you pay.">
      <h2>Where we deliver</h2>
      <p>We deliver to all 64 districts of Bangladesh.</p>

      <h2>Delivery charge</h2>
      <p>The charge depends on the district you choose at checkout. You see it before you place the order, and the total shown at checkout is the total you pay.</p>
      <table>
        <thead>
          <tr><th>Delivery to</th><th>Charge</th><th>Usual time</th></tr>
        </thead>
        <tbody>
          <tr><td>Inside Dhaka ({inside})</td><td>{formatPrice(shippingConfig.insideDhakaFee)}</td><td>{delivery.insideDhaka}</td></tr>
          <tr><td>Everywhere else in Bangladesh</td><td>{formatPrice(shippingConfig.outsideDhakaFee)}</td><td>{delivery.outsideDhaka}</td></tr>
        </tbody>
      </table>
      <p>Delivery time is counted from the day we confirm your order. It is an estimate, not a promise: holidays, weather, strikes and courier delays can add time.</p>

      <h2>Payment</h2>
      <p>You pay cash on delivery: the product price plus the delivery charge, to the delivery person when you receive the parcel. We do not ask for any money in advance.</p>

      <h2>After you order</h2>
      <ul>
        <li>We may call the mobile number you gave to confirm your order. Please keep it switched on and give a correct address, thana or upazila and district.</li>
        <li>If we or the courier cannot reach you after {delivery.unreachableAttempts} attempts, the order may be cancelled.</li>
        <li>Track your order any time on the <a href="/track">tracking page</a> with your order number and the mobile number you used.</li>
        <li>If the address or number you gave is wrong and the parcel cannot be delivered, we may cancel the order.</li>
      </ul>

      <h2>When your parcel arrives</h2>
      <p>If the parcel looks damaged or opened, tell the delivery person and contact us the same day. See our <a href="/returns">return policy</a> for what happens next.</p>

      <h2>Contact us</h2>
      <ContactDetails />
    </PolicyPage>
  );
}
