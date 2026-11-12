"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { adminFetch } from "@/lib/admin-client";
import { getBrowserSupabase } from "@/lib/supabase-browser";
import AdminMfa from "./AdminMfa";
import { pageWidth } from "./ui";

const NAV = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/queue", label: "Supplier queue" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/home", label: "Homepage" },
  { href: "/admin/social", label: "Social" },
  { href: "/admin/inbox", label: "Inbox" },
  { href: "/admin/ai", label: "AI" },
  { href: "/admin/blocklist", label: "Blocklist" },
  { href: "/admin/settings", label: "Settings" },
];

type Gate = { kind: "loading" } | { kind: "ok"; email: string } | { kind: "mfa"; mode: "enroll" | "verify" } | { kind: "signed-out" } | { kind: "not-admin"; email: string } | { kind: "setup" } | { kind: "unavailable" } | { kind: "error" };

const card = "mx-auto max-w-md rounded-card border border-line p-5 text-sm";

/** The frame around every admin screen: checks that the person is an admin, then shows the menu. Screens never render for anyone else. */
export default function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [gate, setGate] = useState<Gate>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = getBrowserSupabase();
      if (!supabase) return void (!cancelled && setGate({ kind: "unavailable" }));
      try {
        const { status, data } = await adminFetch<{ email?: string; mfa?: { state?: string } }>("/api/admin/me");
        if (cancelled) return;
        const mfa = data?.mfa?.state;
        if (status === 200 && data?.ok && (mfa === "enroll" || mfa === "verify")) setGate({ kind: "mfa", mode: mfa });
        else if (status === 200 && data?.ok) setGate({ kind: "ok", email: String(data.email ?? "") });
        else if (status === 401) setGate({ kind: "signed-out" });
        else if (status === 403) {
          const { data: session } = await supabase.auth.getSession();
          if (!cancelled) setGate({ kind: "not-admin", email: session.session?.user.email ?? "" });
        } else if (status === 503) setGate({ kind: "setup" });
        else setGate({ kind: "error" });
      } catch {
        if (!cancelled) setGate({ kind: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  async function signOut() {
    await getBrowserSupabase()?.auth.signOut();
    setGate({ kind: "signed-out" });
  }

  if (gate.kind !== "ok") {
    return (
      <div className={`${pageWidth} py-10`}>
        {gate.kind === "loading" && <div className="skeleton mx-auto h-32 max-w-md" aria-busy="true" />}
        {gate.kind === "mfa" && (
          <AdminMfa
            mode={gate.mode}
            onDone={() => {
              setGate({ kind: "loading" });
              setAttempt((n) => n + 1);
            }}
            onSignOut={signOut}
          />
        )}
        {gate.kind === "signed-out" && (
          <div className={card}>
            <h1 className="text-xl font-extrabold text-ink">Admin</h1>
            <p className="mt-2 text-muted">Sign in with your admin account.</p>
            <Link href={`/account/login?next=${encodeURIComponent(pathname.startsWith("/admin") ? pathname : "/admin")}`} className="btn btn-primary mt-4 w-full">Sign in</Link>
          </div>
        )}
        {gate.kind === "not-admin" && (
          <div className={card}>
            <h1 className="text-xl font-extrabold text-ink">Not an admin</h1>
            <p className="mt-2 text-muted">{gate.email || "This account"} is not on the admin list. To make it one, run this in the Supabase SQL Editor:</p>
            <pre className="mt-3 overflow-x-auto rounded-control bg-surface p-3 text-xs text-ink">{`insert into admin_users (user_id)\nselect id from auth.users\nwhere email = '${gate.email.replace(/'/g, "''")}';`}</pre>
            <button type="button" onClick={signOut} className="btn btn-outline mt-4 w-full">Sign out</button>
          </div>
        )}
        {gate.kind === "setup" && (
          <div className={card}>
            <h1 className="text-xl font-extrabold text-ink">Admin is not set up yet</h1>
            <p className="mt-2 text-muted">Run <span className="font-semibold">supabase/migrations/0005_admin.sql</span> in the Supabase SQL Editor, then reload this page.</p>
          </div>
        )}
        {gate.kind === "unavailable" && <div className={card}><p className="text-muted">Sign-in is not set up on this site (the public Supabase settings are missing).</p></div>}
        {gate.kind === "error" && (
          <div className={card}>
            <p className="text-muted">We could not check your access. Please check your connection and reload.</p>
            <button type="button" onClick={() => window.location.reload()} className="btn btn-primary mt-4 w-full">Reload</button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="border-b border-line bg-surface">
        <div className={`${pageWidth} flex items-center justify-between gap-3 py-2`}>
          <Link href="/admin" className="font-display text-base font-extrabold text-brand-700">Admin</Link>
          <div className="flex items-center gap-3 text-sm">
            <Link href="/" className="font-semibold text-brand-700 hover:text-brand-800">View shop</Link>
            <button type="button" onClick={signOut} className="font-semibold text-muted hover:text-ink">Sign out</button>
          </div>
        </div>
      </div>
      <nav aria-label="Admin" className="sticky top-0 z-30 border-b border-line bg-white">
        <ul className={`${pageWidth} flex gap-2 overflow-x-auto py-2 text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}>
          {NAV.map((item) => {
            const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
            return (
              <li key={item.href} className="shrink-0">
                <Link href={item.href} aria-current={active ? "page" : undefined} className={`flex min-h-10 items-center rounded-full px-4 font-semibold ${active ? "bg-brand-700 text-white" : "text-ink hover:bg-surface"}`}>
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className={`${pageWidth} py-5 sm:py-8`}>{children}</div>
    </>
  );
}
