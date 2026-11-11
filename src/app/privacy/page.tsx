import type { Metadata } from "next";
import PolicyPage, { ContactDetails } from "@/components/PolicyPage";
import { siteConfig } from "@/lib/config";
import { RETENTION } from "@/lib/policies";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What personal information MIx Shop BD collects, why, who sees it, and how long we keep it.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  const pixel = Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID);
  const cloudflare = Boolean(process.env.NEXT_PUBLIC_CF_ANALYTICS_TOKEN);
  return (
    <PolicyPage title="Privacy policy" path="/privacy" intro={`This page explains what ${siteConfig.name} collects about you, why, who sees it and how long we keep it.`}>
      <h2>What we collect</h2>
      <ul>
        <li><strong>When you order:</strong> your name, mobile number, email (optional), district, thana or upazila, full address, delivery note, and the products you order.</li>
        <li><strong>If you create an account:</strong> your email and a password. We never see your password; it is handled by our sign-in provider. We also keep the name, number and address you save.</li>
        <li><strong>When you track an order:</strong> the order number and mobile number you type, to find your order.</li>
        <li><strong>If you write to our Facebook Page or Instagram:</strong> your message or comment, and the number Meta gives our Page to identify you in that chat. We do not ask Meta for your name or profile. If you place an order in a chat, we collect the order details above.</li>
        <li><strong>Technical data:</strong> your network address is used to limit abuse. We store it only in scrambled form, for around {RETENTION.rateLimitHours} hours. Our hosting provider also keeps ordinary server logs.</li>
        <li><strong>In your browser:</strong> your cart is kept on your own device, and if you sign in, your sign-in session is too.</li>
      </ul>

      <h2>Why we use it</h2>
      <ul>
        <li>To confirm, deliver and track your order, and to contact you about it.</li>
        <li>To answer your messages and comments.</li>
        <li>To prevent fake orders and abuse, and to keep our accounts of sales.</li>
        <li>To understand how the website is used, so we can improve it{pixel || cloudflare ? "" : " (we do not use any analytics tool at the moment)"}.</li>
      </ul>

      <h2>Who sees it</h2>
      <ul>
        <li><strong>Our supplier and the courier</strong> receive your name, mobile number, address and the products, so they can deliver your order.</li>
        <li><strong>Service providers that run the shop for us:</strong> Cloudflare (hosting), Supabase (database and sign-in) and Telegram (we receive an alert about each new order, with its details).</li>
        <li><strong>Meta</strong> (Facebook, Messenger, Instagram) carries your messages and comments to us and our replies to you, under Meta&rsquo;s own terms.</li>
        <li><strong>AI services.</strong> To sort comments and write replies we send the text of a comment (and sometimes of a Messenger message) to AI providers: Google, Groq, OpenRouter and Cloudflare. We do not send your name, mobile number or address to them. Please do not write personal details in public comments.</li>
        {pixel && <li><strong>Meta Pixel.</strong> We use it to measure visits and orders and to show our ads to the right people. It receives which pages and products you view, what you add to your cart and the value of an order, but not your name, phone number or address.</li>}
        {cloudflare && <li><strong>Cloudflare Web Analytics</strong> counts visits without cookies and without tracking you across sites.</li>}
        <li>We do not sell your information. We share it with authorities only when the law requires it.</li>
      </ul>

      <h2>How long we keep it</h2>
      <ul>
        <li><strong>Orders</strong> (name, number, address, products) are kept as long as we need them to run the shop, handle returns and keep our sales records.</li>
        <li><strong>Messages and comments</strong> from our Facebook Page and Instagram are deleted after {RETENTION.botDays} days.</li>
        <li><strong>Technical logs of AI requests</strong> (which provider answered, never the text) are deleted after {RETENTION.aiLogDays} days.</li>
        <li><strong>Your account</strong> stays until you ask us to delete it.</li>
      </ul>

      <h2>Your choices</h2>
      <p>You can ask us to show you what we hold about you, correct it, or delete it (we may have to keep order records we need for our accounts or for the law). You can also use the website without an account. To ask, contact us below.</p>

      <h2>Security</h2>
      <p>Orders, accounts and messages are stored in a protected database. Only our server and our admin can read them, and the admin area needs a password. No system is perfectly secure, so we cannot promise absolute safety.</p>

      <h2>Children</h2>
      <p>The shop is meant for adults. If a child orders, we may ask an adult to confirm the order.</p>

      <h2>Changes</h2>
      <p>We may update this page. The date at the top shows the latest version.</p>

      <h2>Contact us</h2>
      <ContactDetails />
    </PolicyPage>
  );
}
