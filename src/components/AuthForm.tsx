"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { getBrowserSupabase } from "@/lib/supabase-browser";
import { TextField } from "./Field";
import { pageWidth } from "./ui";

type Mode = "login" | "register" | "forgot";

const TITLE: Record<Mode, string> = { login: "Sign in", register: "Create your account", forgot: "Reset your password" };
const MIN_PASSWORD = 8;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Sign in, create an account, or ask for a password reset email. Accounts are optional: guests can always order. */
export default function AuthForm({ next }: { next: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  function switchTo(next: Mode) {
    setMode(next);
    setError(null);
    setInfo(null);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setInfo(null);

    const supabase = getBrowserSupabase();
    if (!supabase) {
      setError("Accounts are not available right now. You can still order as a guest.");
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL.test(cleanEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (mode !== "forgot" && password.length < MIN_PASSWORD) {
      setError(`Your password needs at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (mode === "register" && name.trim().length < 2) {
      setError("Enter your name.");
      return;
    }

    setBusy(true);
    try {
      if (mode === "login") {
        const { error: failure } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (failure) setError(failure.message);
        else router.push(next);
      } else if (mode === "register") {
        const { data, error: failure } = await supabase.auth.signUp({ email: cleanEmail, password, options: { data: { full_name: name.trim() } } });
        if (failure) setError(failure.message);
        else if (data.session) router.push(next);
        else setInfo("Almost done. Check your email and follow the link to confirm your account, then sign in.");
      } else {
        const { error: failure } = await supabase.auth.resetPasswordForEmail(cleanEmail, { redirectTo: `${window.location.origin}/account/reset` });
        if (failure) setError(failure.message);
        else setInfo("If that email has an account, a reset link is on its way. Check your inbox.");
      }
    } catch {
      setError("We could not reach the server. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`${pageWidth} py-8 sm:py-12`}>
      <div className="mx-auto max-w-md">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">{TITLE[mode]}</h1>
        <p className="mt-1 text-sm text-muted">
          {next === "/checkout" ? "Sign in to use your saved details at checkout. " : ""}No account needed to order: you can check out as a guest.
        </p>

        <form onSubmit={onSubmit} noValidate className="mt-5 space-y-4 rounded-card border border-line p-4 sm:p-5">
          {mode === "register" && <TextField id="au-name" label="Your name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} required />}
          <TextField id="au-email" label="Email" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          {mode !== "forgot" && (
            <TextField
              id="au-password"
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              hint={mode === "register" ? `At least ${MIN_PASSWORD} characters.` : undefined}
              required
            />
          )}
          {error && <p role="alert" className="rounded-control bg-red-50 p-3 text-sm text-danger">{error}</p>}
          {info && <p role="status" className="rounded-control bg-brand-50 p-3 text-sm text-brand-800">{info}</p>}
          <button type="submit" disabled={busy} className="btn btn-primary w-full disabled:cursor-wait disabled:opacity-70">
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : mode === "register" ? "Create account" : "Send reset link"}
          </button>
        </form>

        <div className="mt-4 space-y-2 text-center text-sm">
          {mode === "login" && (
            <>
              <p><button type="button" onClick={() => switchTo("forgot")} className="font-semibold text-brand-700 hover:text-brand-800">Forgot your password?</button></p>
              <p className="text-muted">New here? <button type="button" onClick={() => switchTo("register")} className="font-semibold text-brand-700 hover:text-brand-800">Create an account</button></p>
            </>
          )}
          {mode !== "login" && (
            <p><button type="button" onClick={() => switchTo("login")} className="font-semibold text-brand-700 hover:text-brand-800">Back to sign in</button></p>
          )}
          <p><Link href="/track" className="font-semibold text-brand-700 hover:text-brand-800">Track an order without an account</Link></p>
        </div>
      </div>
    </div>
  );
}
