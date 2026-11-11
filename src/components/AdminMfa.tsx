"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getBrowserSupabase } from "@/lib/supabase-browser";
import { TextField } from "./Field";

const card = "mx-auto max-w-md rounded-card border border-line p-5 text-sm";

interface Setup {
  factorId: string;
  qr: string;
  secret: string;
}

function explain(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (/mfa_totp_enroll_not_enabled|not enabled|disabled/i.test(message)) {
    return "Authenticator codes are switched off in your Supabase project. Turn on TOTP in the project's Authentication settings (Multi-Factor), then reload.";
  }
  return "We could not start the check. Please reload and try again.";
}

/**
 * The second step of the admin sign-in. "enroll" links an authenticator app (Google Authenticator, Microsoft Authenticator,
 * Authy, 1Password and so on) by QR code the first time; "verify" asks for the 6-digit code on every later sign-in.
 */
export default function AdminMfa({ mode, onDone, onSignOut }: { mode: "enroll" | "verify"; onDone: () => void; onSignOut: () => void }) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = getBrowserSupabase();
      if (!supabase) {
        if (!cancelled) {
          setError("Sign-in is not set up on this site.");
          setLoading(false);
        }
        return;
      }
      try {
        const { data: list, error: listError } = await supabase.auth.mfa.listFactors();
        if (listError) throw listError;
        if (mode === "verify") {
          const factor = list?.totp?.[0];
          if (!factor) throw new Error("no factor");
          if (!cancelled) setFactorId(factor.id);
        } else {
          // A half-finished earlier attempt would block a new one with the same name, so clear it first.
          for (const f of list?.all ?? []) if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
          const { data, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: "totp", issuer: "MELVORA BD", friendlyName: `Admin ${Date.now().toString(36)}` });
          if (enrollError || !data) throw enrollError ?? new Error("enroll failed");
          if (!cancelled) setSetup({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
        }
      } catch (e) {
        if (!cancelled) setError(explain(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const id = setup?.factorId ?? factorId;
    const supabase = getBrowserSupabase();
    if (!id || !supabase || busy) return;
    if (!/^\d{6}$/.test(code.trim())) return setError("Enter the 6-digit code from your app.");
    setBusy(true);
    setError(null);
    try {
      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code: code.trim() });
      if (verifyError) {
        setError("That code did not work. Use the newest code from your app, and make sure the clock on your phone is set automatically.");
        setCode("");
        return;
      }
      onDone();
    } catch {
      setError("We could not reach the server. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="skeleton mx-auto h-48 max-w-md" aria-busy="true" />;

  return (
    <div className={card}>
      <h1 className="text-xl font-extrabold text-ink">{mode === "enroll" ? "Set up two-step sign-in" : "Enter your code"}</h1>
      {mode === "enroll" ? (
        <p className="mt-2 text-muted">The admin needs a code from an authenticator app as well as the password. Scan this with Google Authenticator, Microsoft Authenticator, Authy or 1Password, then type the 6-digit code it shows.</p>
      ) : (
        <p className="mt-2 text-muted">Open your authenticator app and type the 6-digit code for MELVORA BD.</p>
      )}

      {setup && (
        <div className="mt-4 flex flex-col items-center gap-3">
          {/* The QR code is a small picture from Supabase, passed as data. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="QR code to link your authenticator app" width={176} height={176} className="rounded-control border border-line bg-white p-2" />
          <p className="text-center text-xs text-muted">Cannot scan? Enter this key in the app instead:</p>
          <code className="break-all rounded-control bg-surface px-3 py-2 text-center text-xs text-ink">{setup.secret}</code>
        </div>
      )}

      {(setup || factorId) && (
        <form onSubmit={submit} noValidate className="mt-4 space-y-3">
          <TextField id="mfa-code" label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
          <button type="submit" disabled={busy} className="btn btn-primary w-full">{busy ? "Checking..." : mode === "enroll" ? "Turn on and continue" : "Continue"}</button>
        </form>
      )}

      {error && <p role="alert" className="mt-3 rounded-control bg-red-50 p-3 text-danger">{error}</p>}

      <button type="button" onClick={onSignOut} className="btn btn-outline mt-4 w-full">Sign out</button>
      {mode === "verify" && (
        <p className="mt-4 text-xs text-muted">Lost your phone? In Supabase open Authentication, then Users, choose your account and remove its factor. Then sign in again to set up a new one.</p>
      )}
    </div>
  );
}
