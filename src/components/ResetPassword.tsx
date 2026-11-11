"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { getBrowserSupabase } from "@/lib/supabase-browser";
import { TextField } from "./Field";
import { pageWidth } from "./ui";

const MIN_PASSWORD = 8;

/** The page a password reset email links to. Supabase signs the customer in from the link, then they choose a new password. */
export default function ResetPassword() {
  const router = useRouter();
  const [ready, setReady] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setReady(false);
      return;
    }
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session)) setReady(true);
    });
    supabase.auth.getSession().then(({ data: current }) => setReady((r) => (r === true ? true : Boolean(current.session))));
    return () => data.subscription.unsubscribe();
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (password.length < MIN_PASSWORD) return setError(`Your password needs at least ${MIN_PASSWORD} characters.`);
    if (password !== confirm) return setError("The two passwords do not match.");
    const supabase = getBrowserSupabase();
    if (!supabase) return setError("Accounts are not available right now.");
    setBusy(true);
    try {
      const { error: failure } = await supabase.auth.updateUser({ password });
      if (failure) setError(failure.message);
      else router.push("/account");
    } catch {
      setError("We could not reach the server. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`${pageWidth} py-8 sm:py-12`}>
      <div className="mx-auto max-w-md">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Choose a new password</h1>
        {ready === null ? (
          <div className="skeleton mt-5 h-40 w-full" aria-busy="true" />
        ) : ready ? (
          <form onSubmit={onSubmit} noValidate className="mt-5 space-y-4 rounded-card border border-line p-4 sm:p-5">
            <TextField id="rp-password" label="New password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" hint={`At least ${MIN_PASSWORD} characters.`} required />
            <TextField id="rp-confirm" label="Repeat new password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
            {error && <p role="alert" className="rounded-control bg-red-50 p-3 text-sm text-danger">{error}</p>}
            <button type="submit" disabled={busy} className="btn btn-primary w-full disabled:cursor-wait disabled:opacity-70">{busy ? "Please wait…" : "Save new password"}</button>
          </form>
        ) : (
          <div className="mt-5 rounded-card border border-line p-5 text-sm">
            <p className="text-ink">This reset link is not valid any more. Request a new one and try again.</p>
            <Link href="/account/login" className="btn btn-primary mt-4">Back to sign in</Link>
          </div>
        )}
      </div>
    </div>
  );
}
