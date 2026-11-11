"use client";

import { useState, type FormEvent } from "react";
import { adminFetch, useAdminResource } from "@/lib/admin-client";
import type { BotSettingsErrors } from "@/lib/bot/config";
import type { CommentView, ConversationView, InboxOverview } from "@/lib/bot/summary";
import type { CommentCategory } from "@/lib/bot/types";
import { formatAgo } from "@/lib/format";
import { TextField } from "./Field";

const card = "rounded-card border border-line p-4";

const COMMENT_STATE: Record<CommentView["state"], { label: string; tone: string }> = {
  replied: { label: "Answered", tone: "bg-green-50 text-success" },
  received: { label: "Working", tone: "bg-surface text-muted" },
  ignored: { label: "No reply", tone: "bg-surface text-muted" },
  needs_you: { label: "Needs you", tone: "bg-red-50 text-danger" },
  failed: { label: "Failed", tone: "bg-red-50 text-danger" },
};

const CATEGORY: Record<CommentCategory, string> = { price: "Price", stock: "Stock", order: "Order", complaint: "Complaint", spam: "Spam", other: "Other" };

type Form = { enabled: boolean; comments: boolean; messenger: boolean; commentsPerHour: string; commentsPerDay: string; messagesPerHour: string };

const toForm = (s: InboxOverview["settings"]): Form => ({ enabled: s.enabled, comments: s.comments, messenger: s.messenger, commentsPerHour: String(s.commentsPerHour), commentsPerDay: String(s.commentsPerDay), messagesPerHour: String(s.messagesPerHour) });

function SettingsForm({ overview, onSaved }: { overview: InboxOverview; onSaved: () => void }) {
  const [form, setForm] = useState<Form>(toForm(overview.settings));
  const [errors, setErrors] = useState<BotSettingsErrors>({});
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
      const settings = { enabled: form.enabled, comments: form.comments, messenger: form.messenger, commentsPerHour: number(form.commentsPerHour), commentsPerDay: number(form.commentsPerDay), messagesPerHour: number(form.messagesPerHour) };
      const { status, data } = await adminFetch("/api/admin/inbox", { method: "POST", body: { action: "save_settings", settings } });
      if (status === 200 && data?.ok) {
        setMessage({ ok: true, text: "Saved. The bot uses these settings from the next message." });
        onSaved();
      } else {
        if (data?.fieldErrors) setErrors(data.fieldErrors as BotSettingsErrors);
        setMessage({ ok: false, text: data?.error?.message ?? "We could not save that. Please try again." });
      }
    } catch {
      setMessage({ ok: false, text: "We could not reach the server. Please check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  const check = (key: "enabled" | "comments" | "messenger", label: string) => (
    <label className="flex min-h-11 items-center gap-3 text-sm font-medium text-ink">
      <input type="checkbox" checked={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.checked }))} className="h-5 w-5" />
      {label}
    </label>
  );

  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <section className={`${card} space-y-3`} aria-labelledby="ib-switch">
        <h2 id="ib-switch" className="text-lg font-bold text-ink">Automatic replies</h2>
        {check("enabled", "Answer comments and messages automatically")}
        {!form.enabled && <p className="text-sm text-muted">Switched off: Meta’s messages are still saved here, but nothing is answered. Turn this on after you have tested with a friend’s account.</p>}
        {errors.enabled && <p className="text-sm text-danger">{errors.enabled}</p>}
        {check("comments", "Reply to comments on our posts")}
        {check("messenger", "Reply to Messenger messages")}
        <TextField id="ib-ch" label="Comment replies per hour (whole page)" type="number" inputMode="numeric" min={1} max={200} value={form.commentsPerHour} onChange={(e) => setForm((f) => ({ ...f, commentsPerHour: e.target.value }))} error={errors.commentsPerHour} />
        <TextField id="ib-cd" label="Comment replies per day (whole page)" type="number" inputMode="numeric" min={1} max={1000} value={form.commentsPerDay} onChange={(e) => setForm((f) => ({ ...f, commentsPerDay: e.target.value }))} error={errors.commentsPerDay} />
        <TextField id="ib-mh" label="Bot messages per hour to one person" type="number" inputMode="numeric" min={1} max={60} value={form.messagesPerHour} onChange={(e) => setForm((f) => ({ ...f, messagesPerHour: e.target.value }))} error={errors.messagesPerHour} />
        <p className="text-xs text-muted">Keep the limits modest. Many identical replies in a short time can make Meta treat the page as spam.</p>
      </section>
      {message && <p role={message.ok ? "status" : "alert"} className={`rounded-control p-3 text-sm ${message.ok ? "bg-brand-50 text-brand-800" : "bg-red-50 text-danger"}`}>{message.text}</p>}
      <button type="submit" disabled={busy} className="btn btn-primary min-h-11 w-full disabled:opacity-60 sm:w-auto">{busy ? "Saving…" : "Save settings"}</button>
    </form>
  );
}

type ThreadState = { status: "loading" } | { status: "ready"; messages: { direction: "in" | "out"; body: string; createdAt: string }[] } | { status: "error" };

function Conversation({ c, busy, onAct }: { c: ConversationView; busy: boolean; onAct: (action: "take_over" | "resume" | "mark_seen", id: number) => void }) {
  const [thread, setThread] = useState<ThreadState | null>(null);

  async function toggle() {
    if (thread) return setThread(null);
    setThread({ status: "loading" });
    try {
      const { status, data } = await adminFetch<{ messages: { direction: "in" | "out"; body: string; createdAt: string }[] }>(`/api/admin/inbox?thread=${c.id}`);
      setThread(status === 200 && data?.ok ? { status: "ready", messages: data.messages } : { status: "error" });
    } catch {
      setThread({ status: "error" });
    }
  }

  return (
    <li className="space-y-1.5 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-ink">{c.label}</span>
        <span className="flex flex-wrap items-center gap-1.5">
          {c.inOrder && <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800">Ordering</span>}
          {c.handoff && <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-bold text-muted">Bot paused</span>}
          {c.needsAttention && <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-bold text-danger">Needs you</span>}
        </span>
      </div>
      <p className="text-xs text-muted">{c.lastMessageAt ? formatAgo(c.lastMessageAt) : "No messages"}{c.reason ? ` · ${c.reason}` : ""}</p>
      {c.lastText && <p className="line-clamp-2 break-words text-ink"><span className="text-muted">{c.lastFrom === "customer" ? "Customer: " : "Bot: "}</span>{c.lastText}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={toggle} className="btn btn-outline min-h-9 px-3 text-xs">{thread ? "Hide messages" : "Read messages"}</button>
        {c.handoff ? (
          <button type="button" disabled={busy} onClick={() => onAct("resume", c.id)} className="btn btn-outline min-h-9 px-3 text-xs disabled:opacity-60">Resume bot</button>
        ) : (
          <button type="button" disabled={busy} onClick={() => onAct("take_over", c.id)} className="btn btn-outline min-h-9 px-3 text-xs disabled:opacity-60">Take over</button>
        )}
        {c.needsAttention && <button type="button" disabled={busy} onClick={() => onAct("mark_seen", c.id)} className="btn btn-outline min-h-9 px-3 text-xs disabled:opacity-60">Mark as seen</button>}
      </div>
      {thread?.status === "loading" && <div className="skeleton h-16 w-full" aria-busy="true" />}
      {thread?.status === "error" && <p role="alert" className="text-xs text-danger">We could not load the messages.</p>}
      {thread?.status === "ready" && (
        <ul className="space-y-1.5 rounded-control bg-surface p-2">
          {thread.messages.length === 0 && <li className="text-xs text-muted">No messages saved.</li>}
          {thread.messages.map((m, i) => (
            <li key={i} className={`max-w-[90%] whitespace-pre-line break-words rounded-control px-2.5 py-1.5 text-xs ${m.direction === "in" ? "bg-white text-ink" : "ml-auto bg-brand-50 text-brand-800"}`}>
              {m.body}
              <span className="mt-0.5 block text-[10px] text-muted">{m.direction === "in" ? "Customer" : "Bot or page"} · {formatAgo(m.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">Reply to this person in your Page inbox (Meta Business Suite). Typing a reply there also pauses the bot for them.</p>
    </li>
  );
}

function Comment({ c, busy, onDismiss }: { c: CommentView; busy: boolean; onDismiss: (id: number) => void }) {
  const state = COMMENT_STATE[c.state];
  return (
    <li className="space-y-1.5 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-ink">{c.author} <span className="font-normal text-muted">· {c.platform === "facebook" ? "Facebook" : "Instagram"}{c.category ? ` · ${CATEGORY[c.category]}` : ""}</span></span>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${state.tone}`}>{state.label}</span>
      </div>
      <p className="text-xs text-muted">{formatAgo(c.createdAt)}{c.aiSource ? ` · reply by ${c.aiSource}` : ""}</p>
      <p className="break-words text-ink">{c.text}</p>
      {c.replyText && <p className="whitespace-pre-line break-words rounded-control bg-surface p-2 text-xs text-muted">{c.replyText}</p>}
      {c.error && <p className="break-words text-xs text-danger">{c.error}</p>}
      {c.state === "needs_you" && <button type="button" disabled={busy} onClick={() => onDismiss(c.id)} className="btn btn-outline min-h-9 px-3 text-xs disabled:opacity-60">Dealt with</button>}
    </li>
  );
}

export default function AdminInbox() {
  const { state, reload } = useAdminResource<{ data: InboxOverview }>("/api/admin/inbox");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const data = state.data?.data;

  async function post(body: Record<string, unknown>, done: string) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const { status, data: reply } = await adminFetch("/api/admin/inbox", { method: "POST", body });
      if (status === 200 && reply?.ok) {
        setMessage(done);
        reload();
      } else setMessage(reply?.error?.message ?? "We could not do that. Please try again.");
    } catch {
      setMessage("We could not reach the server. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const act = (action: "take_over" | "resume" | "mark_seen", id: number) =>
    post({ action, id }, action === "take_over" ? "The bot will stay quiet for this person." : action === "resume" ? "The bot will answer this person again." : "Marked as seen.");

  return (
    <div className="max-w-2xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Inbox</h1>
        <button type="button" onClick={reload} className="btn btn-outline min-h-10">Refresh</button>
      </div>
      <p className="text-sm text-muted">
        The bot answers comments on your posts and Messenger messages. Prices and stock always come from your database. When someone asks for a person, complains, or an order cannot be placed, the bot stops for that person and you get a Telegram alert.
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
          <section aria-label="Status" className={`${card} space-y-2 text-sm text-ink`}>
            <p>
              <span className={`mr-2 rounded-full px-2.5 py-0.5 text-xs font-bold ${data.settings.enabled ? "bg-green-50 text-success" : "bg-surface text-muted"}`}>{data.settings.enabled ? "On" : "Off"}</span>
              Last 24 hours: {data.repliesLast24h.comments} comment {data.repliesLast24h.comments === 1 ? "reply" : "replies"}, {data.repliesLast24h.messages} Messenger {data.repliesLast24h.messages === 1 ? "message" : "messages"}.
            </p>
            {!data.webhook.ready && <p className="text-amber-800">Meta cannot deliver comments and messages yet. Add these secrets to the website: {data.webhook.missing.join(", ")}.</p>}
            {!data.replies.ready && <p className="text-amber-800">The bot cannot answer on the Page yet. Add: {data.replies.missing.join(", ")}.</p>}
            {data.queue.waiting > 0 && <p className="text-muted">{data.queue.waiting} {data.queue.waiting === 1 ? "event is" : "events are"} waiting for the next scheduled run (GitHub Actions, <span className="font-semibold">Comment and Messenger bot</span>).</p>}
            {data.queue.uncertain > 0 && <p className="font-semibold text-danger">{data.queue.uncertain} {data.queue.uncertain === 1 ? "reply may" : "replies may"} or may not have gone out. Check your Page before answering by hand, so the customer does not get two.</p>}
            {data.needsYou.length > 0 && <p className="font-semibold text-danger">{data.needsYou.length} {data.needsYou.length === 1 ? "conversation needs" : "conversations need"} you.</p>}
            {data.commentsNeedingYou > 0 && <p className="font-semibold text-danger">{data.commentsNeedingYou} {data.commentsNeedingYou === 1 ? "comment needs" : "comments need"} you.</p>}
          </section>

          <SettingsForm key={JSON.stringify(data.settings)} overview={data} onSaved={reload} />

          {message && <p role="status" className="rounded-control bg-surface p-3 text-sm text-ink">{message}</p>}

          {data.needsYou.length > 0 && (
            <section aria-label="Needs you">
              <h2 className="mb-2 text-lg font-bold text-ink">Needs you</h2>
              <ul className="divide-y divide-line rounded-card border border-line">{data.needsYou.map((c) => <Conversation key={c.id} c={c} busy={busy} onAct={act} />)}</ul>
            </section>
          )}

          <section aria-label="Conversations">
            <h2 className="mb-2 text-lg font-bold text-ink">Messenger conversations</h2>
            {data.conversations.length === 0 ? <p className="text-sm text-muted">No messages yet.</p> : <ul className="divide-y divide-line rounded-card border border-line">{data.conversations.filter((c) => !c.needsAttention).map((c) => <Conversation key={c.id} c={c} busy={busy} onAct={act} />)}</ul>}
          </section>

          <section aria-label="Comments">
            <h2 className="mb-2 text-lg font-bold text-ink">Recent comments</h2>
            {data.comments.length === 0 ? <p className="text-sm text-muted">No comments yet.</p> : <ul className="divide-y divide-line rounded-card border border-line">{data.comments.map((c) => <Comment key={c.id} c={c} busy={busy} onDismiss={(id) => post({ action: "dismiss_comment", id }, "Marked as dealt with.")} />)}</ul>}
          </section>
        </>
      )}
    </div>
  );
}
