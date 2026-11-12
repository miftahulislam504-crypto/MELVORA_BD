import type { Metadata } from "next";
import WishlistView from "@/components/WishlistView";
import { noIndex } from "@/lib/seo";

export const metadata: Metadata = { title: "Your wishlist", robots: noIndex };

export default function WishlistPage() {
  return <WishlistView />;
}
