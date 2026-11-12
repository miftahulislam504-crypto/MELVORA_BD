"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import BottomNav from "./BottomNav";

/** The shop's header, footer and phone bottom bar, left out on admin screens (which have their own menu). */
export default function SiteChrome({ header, footer, children }: { header: ReactNode; footer: ReactNode; children: ReactNode }) {
  const admin = usePathname().startsWith("/admin");
  return (
    <>
      {!admin && header}
      <main id="main" className="flex-1">{children}</main>
      {!admin && footer}
      {!admin && <BottomNav />}
    </>
  );
}
