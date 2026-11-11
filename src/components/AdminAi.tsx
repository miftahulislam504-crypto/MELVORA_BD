"use client";

import { useState } from "react";
import { adminFetch, useAdminResource } from "@/lib/admin-client";
import { formatAgo } from "@/lib/format";
import type { AiOverview, ProviderStatus, ProviderSummary } from "@/lib/ai/summary";

const card = "rounded-card border border-line p-4";

const STATUS: Record<ProviderStatus, { label: string; tone: string }> = {
  ready: { label: "Ready", tone: "bg-green-50 text-success" },
  paused: { label: "Paused", tone: "bg-amber-50 text-amber-800" },
  off: { label: "Switched off", tone: "bg-surface text-muted" },
  no_key: { label: "No key", tone: "bg-surface text-muted" },
};

const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;

function Provider({ p, index }: { p: ProviderSummary; index: number }) {
  const status = STATUS[p.status];
  return (
    <li className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold text-ink">
          <span className="mr-2 text-muted">{index + 1}.</span>
          {p.id}
        </h3>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${status.tone}`}>{status.label}</span>
      </div>
      <p className="mt-1 break-all text-xs text-muted">{p.model}</p>
      {p.status === "no_key" && <p className="mt-2 text-sm text-muted">Missing: {p.missingEnv.join(", ")}</p>}
      {p.status === "paused" && (
        <p className="mt-2 rounded-control bg-amber-50 p-2 text-xs text-amber-800">
          Skipped until {new Date(p.pausedUntil ?? 0).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} after {p.failures} {p.failures === 1 ? "failure" : "failures"}
          {p.lastError ? `: ${p.lastError}` : ""}
        </p>
      )}
      <p className="mt-2 text-sm text-ink">
        {p.calls === 0 ? "No calls in the last 24 h" : `Last 24 h: ${p.calls} ${p.calls === 1 ? "call" : "calls"}, ${p.ok} ok, ${p.failed} failed${p.avgMs !== null ? `, average ${seconds(p.avgMs)}` : ""}`}
      </p>
      {p.status === "ready" && p.lastError && <p className="mt-1 break-words text-xs text-muted">Last problem: {p.lastError}</p>}
    </li>
  );
}

export default function AdminAi() {
  const { state, reload } = useAdminResource<{ data: AiOverview }>("/api/admin/ai");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const data = state.data?.data;
  const anyPaused = Boolean(data?.providers.some((p) => p.status === "paused"));

  async function resume() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const { status, data: reply } = await adminFetch("/api/admin/ai", { method: "POST", body: { action: "resume" } });
      if (status === 200 && reply?.ok) {
        setMessage("Paused providers will be tried again on the next request.");
        reload();
      } else setMessage(reply?.error?.message ?? "We could not do that. Please try again.");
    } catch {
      setMessage("We could not reach the server. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">AI</h1>
        <button type="button" onClick={reload} className="btn btn-outline min-h-10">Refresh</button>
      </div>
      <p className="text-sm text-muted">
        Captions and replies are written by the first provider below that answers and passes the checks (Bengali text, price and numbers unchanged, no emoji). If none does, a plain template is used. The order, models and limits are in <span className="font-semibold">config/ai-providers.json</span>; keys are set as secrets.
      </p>

      {state.status === "error" && (
        <p role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-red-50 p-3 text-sm text-danger">
          <span>{state.message}</span>
          <button type="button" onClick={reload} className="font-semibold underline">Try again</button>
        </p>
      )}
      {!data && state.status !== "error" && <div className="skeleton h-64 w-full" aria-busy="true" />}

      {data && (
        <>
          {data.warnings.length > 0 && (
            <section aria-label="Config problems" className="space-y-1 rounded-card border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              <h2 className="font-bold">Config problems</h2>
              <ul className="list-disc pl-5">{data.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            </section>
          )}

          {anyPaused && (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={resume} disabled={busy} className="btn btn-primary min-h-11">{busy ? "Working…" : "Try paused providers again"}</button>
              <span className="text-xs text-muted">Use this after fixing a key or model.</span>
            </div>
          )}
          {message && <p role="status" className="rounded-control bg-surface p-3 text-sm text-ink">{message}</p>}

          <section aria-label="Providers">
            <h2 className="mb-2 text-lg font-bold text-ink">Providers, in the order they are tried</h2>
            {data.providers.length === 0 ? (
              <p className="text-sm text-muted">No provider in the config. Only the template is used.</p>
            ) : (
              <ol className="grid gap-3 sm:grid-cols-2">{data.providers.map((p, i) => <Provider key={p.id} p={p} index={i} />)}</ol>
            )}
          </section>

          <section aria-label="Template" className={card}>
            <h2 className="text-base font-bold text-ink">Template (last resort)</h2>
            <p className="mt-1 text-sm text-ink">
              {data.template.used === 0 && data.template.failed === 0 ? "Not needed in the last 24 h." : `Last 24 h: used ${data.template.used} ${data.template.used === 1 ? "time" : "times"}${data.template.failed > 0 ? `, ${data.template.failed} failed the checks (nothing was posted)` : ""}.`}
            </p>
          </section>

          <section aria-label="Recent calls">
            <h2 className="mb-2 text-lg font-bold text-ink">Recent calls</h2>
            {data.recent.length === 0 ? (
              <p className="text-sm text-muted">No calls yet.</p>
            ) : (
              <ul className="divide-y divide-line rounded-card border border-line">
                {data.recent.map((r, i) => (
                  <li key={`${r.created_at}-${i}`} className="p-3 text-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-semibold text-ink">{r.task} <span className="text-muted">via</span> {r.provider}</span>
                      <span className={r.success ? "text-success" : "text-danger"}>{r.success ? "ok" : (r.kind ?? "failed")}</span>
                    </div>
                    <p className="text-xs text-muted">{formatAgo(r.created_at)}{r.latency_ms !== null ? ` · ${seconds(r.latency_ms)}` : ""}</p>
                    {r.error && <p className="mt-0.5 break-words text-xs text-muted">{r.error}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
