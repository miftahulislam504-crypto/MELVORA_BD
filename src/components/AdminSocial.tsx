"use client";

import { useState, type FormEvent } from "react";
import { adminFetch, useAdminResource } from "@/lib/admin-client";
import { formatAgo } from "@/lib/format";
import type { SocialSettingsErrors } from "@/lib/social/config";
import type { PostState, PostView, SocialOverview } from "@/lib/social/summary";
import type { Platform } from "@/lib/social/types";
import { TextField } from "./Field";

const card = "rounded-card border border-line p-4";

const STATE: Record<PostState, { label: string; tone: string }> = {
  posted: { label: "Posted", tone: "bg-green-50 text-success" },
  queued: { label: "Waiting", tone: "bg-surface text-muted" },
  retrying: { label: "Will retry", tone: "bg-amber-50 text-amber-800" },
  needs_you: { label: "Needs you", tone: "bg-red-50 text-danger" },
  skipped: { label: "Skipped", tone: "bg-surface text-muted" },
};

type Form = { enabled: boolean; perDay: string; cooldownDays: string; platforms: Record<Platform, boolean> };

const toForm = (s: SocialOverview["settings"]): Form => ({ enabled: s.enabled, perDay: String(s.perDay), cooldownDays: String(s.cooldownDays), platforms: { ...s.platforms } });

function SettingsForm({ overview, onSaved }: { overview: SocialOverview; onSaved: () => void }) {
  const [form, setForm] = useState<Form>(toForm(overview.settings));
  const [errors, setErrors] = useState<SocialSettingsErrors>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const number = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      const body = { action: "save_settings", settings: { enabled: form.enabled, perDay: number(form.perDay), cooldownDays: number(form.cooldownDays), platforms: form.platforms } };
      const { status, data } = await adminFetch("/api/admin/social", { method: "POST", body });
      if (status === 200 && data?.ok) {
        setMessage({ ok: true, text: "Saved. The next scheduled run uses these settings." });
        onSaved();
      } else {
        if (data?.fieldErrors) setErrors(data.fieldErrors as SocialSettingsErrors);
        setMessage({ ok: false, text: data?.error?.message ?? "We could not save that. Please try again." });
      }
    } catch {
      setMessage({ ok: false, text: "We could not reach the server. Please check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <section className={`${card} space-y-3`} aria-labelledby="so-switch">
        <h2 id="so-switch" className="text-lg font-bold text-ink">Automatic posting</h2>
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium text-ink">
          <input type="checkbox" checked={form.enabled} onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))} className="h-5 w-5" />
          Post automatically at the scheduled times
        </label>
        {!form.enabled && <p className="text-sm text-muted">Switched off: the scheduled job does nothing. Read some sample captions first (run <span className="font-semibold">Social posting</span> in dry-run mode on GitHub), then turn this on.</p>}
        {errors.enabled && <p className="text-sm text-danger">{errors.enabled}</p>}
        <TextField id="so-perday" label="New products per day (each goes to every platform below)" type="number" inputMode="numeric" min={1} max={10} value={form.perDay} onChange={(e) => setForm((f) => ({ ...f, perDay: e.target.value }))} error={errors.perDay} />
        <TextField id="so-cool" label="Do not repeat a product for this many days" type="number" inputMode="numeric" min={0} max={365} value={form.cooldownDays} onChange={(e) => setForm((f) => ({ ...f, cooldownDays: e.target.value }))} error={errors.cooldownDays} />
      </section>

      <section className={`${card} space-y-2`} aria-labelledby="so-platforms">
        <h2 id="so-platforms" className="text-lg font-bold text-ink">Platforms</h2>
        {overview.platforms.map((p) => (
          <div key={p.platform}>
            <label className="flex min-h-11 items-center gap-3 text-sm font-medium text-ink">
              <input type="checkbox" checked={form.platforms[p.platform]} onChange={(e) => setForm((f) => ({ ...f, platforms: { ...f.platforms, [p.platform]: e.target.checked } }))} className="h-5 w-5" />
              {p.label} <span className="font-normal text-muted">picture {p.size}</span>
            </label>
            {!p.ready && <p className="ml-8 text-xs text-amber-800">Secrets missing, so it is skipped until you add: {p.missing.join(", ")}</p>}
          </div>
        ))}
        {errors.platforms && <p className="text-sm text-danger">{errors.platforms}</p>}
      </section>

      {message && <p role={message.ok ? "status" : "alert"} className={`rounded-control p-3 text-sm ${message.ok ? "bg-brand-50 text-brand-800" : "bg-red-50 text-danger"}`}>{message.text}</p>}
      <button type="submit" disabled={busy} className="btn btn-primary min-h-11 w-full disabled:opacity-60 sm:w-auto">{busy ? "Saving…" : "Save settings"}</button>
    </form>
  );
}

function Post({ post, busy, onAct }: { post: PostView; busy: boolean; onAct: (action: "retry" | "skip", id: number) => void }) {
  const state = STATE[post.state];
  return (
    <li className="space-y-1.5 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-ink">{post.platformLabel} <span className="font-normal text-muted">· {post.productName}{post.productCode ? ` (${post.productCode})` : ""}</span></span>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${state.tone}`}>{state.label}</span>
      </div>
      <p className="text-xs text-muted">
        {post.state === "posted" ? `Posted ${formatAgo(post.postedAt)}` : `Created ${formatAgo(post.createdAt)}`}
        {post.attempts > 0 && post.state !== "posted" ? ` · ${post.attempts} ${post.attempts === 1 ? "try" : "tries"}` : ""}
        {post.state === "retrying" && post.nextAttemptAt ? ` · next try after ${new Date(post.nextAttemptAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : ""}
      </p>
      {post.captionPreview && <p className="line-clamp-3 break-words text-ink">{post.captionPreview}</p>}
      {post.error && post.state !== "posted" && <p className="break-words rounded-control bg-surface p-2 text-xs text-muted">{post.errorKind ? `${post.errorKind}: ` : ""}{post.error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {post.url && <a href={post.url} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-brand-700 underline">Open the post</a>}
        {post.imageUrl && <a href={post.imageUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-brand-700 underline">Picture</a>}
        {post.canRetry && <button type="button" disabled={busy} onClick={() => onAct("retry", post.id)} className="btn btn-outline min-h-9 px-3 text-xs disabled:opacity-60">Retry</button>}
        {post.canSkip && <button type="button" disabled={busy} onClick={() => onAct("skip", post.id)} className="btn btn-outline min-h-9 px-3 text-xs disabled:opacity-60">Skip</button>}
      </div>
    </li>
  );
}

export default function AdminSocial() {
  const { state, reload } = useAdminResource<{ data: SocialOverview }>("/api/admin/social");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const data = state.data?.data;

  async function act(action: "retry" | "skip", id: number) {
    if (busyId !== null) return;
    setBusyId(id);
    setMessage(null);
    try {
      const { status, data: reply } = await adminFetch("/api/admin/social", { method: "POST", body: { action, id } });
      if (status === 200 && reply?.ok) {
        setMessage(action === "retry" ? "The next scheduled run will try this post again." : "Skipped.");
        reload();
      } else setMessage(reply?.error?.message ?? "We could not do that. Please try again.");
    } catch {
      setMessage("We could not reach the server. Please check your connection and try again.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="max-w-2xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Social</h1>
        <button type="button" onClick={reload} className="btn btn-outline min-h-10">Refresh</button>
      </div>
      <p className="text-sm text-muted">
        Products are posted to Telegram, Facebook and Instagram on a schedule (GitHub Actions, <span className="font-semibold">Social posting</span>). The picture is drawn from code; the caption comes from the AI router. A post that fails is retried a few times and then you get a Telegram alert.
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
              <h2 className="font-bold">Config problems (config/social.json)</h2>
              <ul className="list-disc pl-5">{data.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            </section>
          )}

          <section aria-label="Status" className={`${card} text-sm text-ink`}>
            <p>
              <span className={`mr-2 rounded-full px-2.5 py-0.5 text-xs font-bold ${data.settings.enabled ? "bg-green-50 text-success" : "bg-surface text-muted"}`}>{data.settings.enabled ? "On" : "Off"}</span>
              Today: {data.postedToday} of {data.settings.perDay} posts.
            </p>
            {data.needsYou > 0 && <p className="mt-2 font-semibold text-danger">{data.needsYou} {data.needsYou === 1 ? "post needs" : "posts need"} you: see below. Fix the cause, then Retry, or Skip.</p>}
          </section>

          <SettingsForm key={JSON.stringify(data.settings)} overview={data} onSaved={reload} />

          {message && <p role="status" className="rounded-control bg-surface p-3 text-sm text-ink">{message}</p>}

          <section aria-label="Recent posts">
            <h2 className="mb-2 text-lg font-bold text-ink">Recent posts</h2>
            {data.recent.length === 0 ? (
              <p className="text-sm text-muted">Nothing posted yet.</p>
            ) : (
              <ul className="divide-y divide-line rounded-card border border-line">{data.recent.map((p) => <Post key={p.id} post={p} busy={busyId !== null} onAct={act} />)}</ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
