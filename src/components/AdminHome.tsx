"use client";

import Image from "next/image";
import { useRef, useState, type ReactNode } from "react";
import { adminFetch, useAdminResource } from "@/lib/admin-client";
import { fromDhakaInput, ICON_KEYS, ICON_LABELS, toDhakaInput, type FeatureItem, type HomeBanner, type HomeContent, type IconKey } from "@/lib/home-content";
import { getAccessToken } from "@/lib/supabase-browser";

type Errors = Record<string, string>;
interface Loaded {
  content: HomeContent;
  banners: HomeBanner[];
}

const box = "rounded-card border border-line bg-white p-4 sm:p-5";
const inputClass = "h-11 w-full rounded-control border border-line bg-white px-3 text-base focus:border-brand-600 focus:outline-none";

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm font-medium text-ink">
      {label}
      <span className="mt-1 block">{children}</span>
      {hint && !error && <span className="mt-1 block text-xs font-normal text-muted">{hint}</span>}
      {error && <span role="alert" className="mt-1 block text-xs font-normal text-danger">{error}</span>}
    </label>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-ink">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 accent-[var(--color-brand-700)]" />
      {label}
    </label>
  );
}

function IconSelect({ value, onChange }: { value: IconKey; onChange: (v: IconKey) => void }) {
  return (
    <select aria-label="Icon" value={value} onChange={(e) => onChange(e.target.value as IconKey)} className={`${inputClass} sm:w-44`}>
      {ICON_KEYS.map((key) => <option key={key} value={key}>{ICON_LABELS[key]}</option>)}
    </select>
  );
}

/** A picture address with an upload button. The address can also be typed or pasted. */
function ImageField({ label, value, onChange, error, hint }: { label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setBusy(true);
    setProblem(null);
    try {
      const token = await getAccessToken();
      if (!token) return setProblem("Please sign in again.");
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/admin/upload", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; url?: string; error?: { message: string } } | null;
      if (response.ok && data?.ok && data.url) onChange(data.url);
      else setProblem(data?.error?.message ?? "The upload failed. Please try again.");
    } catch {
      setProblem("We could not reach the server. Please check your connection and try again.");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <div>
      <Field label={label} error={error ?? problem ?? undefined} hint={hint}>
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="https://..." inputMode="url" className={inputClass} />
      </Field>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" id={`${label}-file`} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
        <label htmlFor={`${label}-file`} className={`btn btn-outline min-h-10 cursor-pointer px-4 text-sm ${busy ? "pointer-events-none opacity-60" : ""}`}>{busy ? "Uploading..." : "Upload a picture"}</label>
        {value && (
          <>
            <Image src={value} alt="" width={64} height={64} unoptimized className="h-16 w-16 rounded-control border border-line bg-brand-800 object-contain" />
            <button type="button" onClick={() => onChange("")} className="text-sm font-semibold text-danger underline">Remove</button>
          </>
        )}
      </div>
    </div>
  );
}

function Notice({ kind, children }: { kind: "ok" | "error"; children: ReactNode }) {
  return <p role={kind === "error" ? "alert" : "status"} className={`rounded-control p-3 text-sm ${kind === "error" ? "bg-red-50 text-danger" : "bg-green-50 text-green-800"}`}>{children}</p>;
}

// ---------------------------------------------------------------------------------------------------------------------
// Slider

interface BannerForm {
  badge: string;
  title: string;
  highlight: string;
  subtitle: string;
  imageUrl: string;
  ctaLabel: string;
  ctaHref: string;
  cta2Label: string;
  cta2Href: string;
  sortOrder: string;
  isActive: boolean;
  startsAt: string;
  endsAt: string;
}

const toForm = (b: HomeBanner | null, order: number): BannerForm => ({
  badge: b?.badge ?? "",
  title: b?.title ?? "",
  highlight: b?.highlight ?? "",
  subtitle: b?.subtitle ?? "",
  imageUrl: b?.imageUrl ?? "",
  ctaLabel: b?.ctaLabel ?? "",
  ctaHref: b?.ctaHref ?? "",
  cta2Label: b?.cta2Label ?? "",
  cta2Href: b?.cta2Href ?? "",
  sortOrder: String(b?.sortOrder ?? order),
  isActive: b?.isActive ?? true,
  startsAt: toDhakaInput(b?.startsAt ?? null),
  endsAt: toDhakaInput(b?.endsAt ?? null),
});

function BannerEditor({ banner, order, onSaved, onDeleted, onCancel }: { banner: HomeBanner | null; order: number; onSaved: (b: HomeBanner) => void; onDeleted?: () => void; onCancel?: () => void }) {
  const [form, setForm] = useState<BannerForm>(() => toForm(banner, order));
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof BannerForm>(key: K, value: BannerForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const body = { ...form, startsAt: fromDhakaInput(form.startsAt), endsAt: fromDhakaInput(form.endsAt) };
      const { status, data } = await adminFetch<{ banner?: HomeBanner }>(banner ? `/api/admin/banners/${banner.id}` : "/api/admin/banners", { method: banner ? "PUT" : "POST", body });
      if ((status === 200 || status === 201) && data?.ok && data.banner) {
        setErrors({});
        setMessage({ kind: "ok", text: "Saved. The slide is live on the homepage." });
        onSaved(data.banner);
      } else {
        setErrors(data?.fieldErrors ?? {});
        setMessage({ kind: "error", text: data?.error?.message ?? "We could not save that. Please try again." });
      }
    } catch {
      setMessage({ kind: "error", text: "We could not reach the server. Please check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!banner || !window.confirm("Delete this slide for good?")) return;
    setBusy(true);
    try {
      const { status, data } = await adminFetch(`/api/admin/banners/${banner.id}`, { method: "DELETE" });
      if (status === 200 && data?.ok) onDeleted?.();
      else setMessage({ kind: "error", text: data?.error?.message ?? "We could not delete that. Please try again." });
    } catch {
      setMessage({ kind: "error", text: "We could not reach the server. Please check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  const text = (key: keyof BannerForm, label: string, hint?: string) => (
    <Field label={label} error={errors[key]} hint={hint}>
      <input value={String(form[key])} onChange={(e) => set(key, e.target.value as never)} className={inputClass} />
    </Field>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {text("badge", "Small badge", "Optional, for example: Premium Shopping Experience")}
        {text("sortOrder", "Order", "Slides show from the lowest number to the highest.")}
        <div className="sm:col-span-2">{text("title", "Headline", "For example: Everyday style, delivered to your door.")}</div>
        {text("highlight", "Words shown in blue", "Optional. Must appear in the headline exactly, for example: door.")}
        {text("subtitle", "Line under the headline")}
        {text("ctaLabel", "Button text")}
        {text("ctaHref", "Button link", "/shop or https://...")}
        {text("cta2Label", "Second button text (desktop)")}
        {text("cta2Href", "Second button link")}
      </div>
      <ImageField label="Picture on the right" value={form.imageUrl} onChange={(v) => set("imageUrl", v)} error={errors.imageUrl} hint="A PNG or WebP with a clear background looks best, about 1200 x 900. Up to 2.5 MB." />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Show from (Bangladesh time)" error={errors.startsAt} hint="Leave empty to show now.">
          <input type="datetime-local" value={form.startsAt} onChange={(e) => set("startsAt", e.target.value)} className={inputClass} />
        </Field>
        <Field label="Show until (Bangladesh time)" error={errors.endsAt} hint="Leave empty to show with no end.">
          <input type="datetime-local" value={form.endsAt} onChange={(e) => set("endsAt", e.target.value)} className={inputClass} />
        </Field>
      </div>
      <Toggle label="Show this slide" checked={form.isActive} onChange={(v) => set("isActive", v)} />
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={save} className="btn btn-primary min-h-11 disabled:opacity-60">{busy ? "Saving..." : banner ? "Save slide" : "Add slide"}</button>
        {banner && <button type="button" disabled={busy} onClick={remove} className="btn btn-outline min-h-11 text-danger disabled:opacity-60">Delete</button>}
        {!banner && onCancel && <button type="button" onClick={onCancel} className="btn btn-outline min-h-11">Cancel</button>}
      </div>
    </div>
  );
}

function SlidesSection({ initial }: { initial: HomeBanner[] }) {
  const [banners, setBanners] = useState(initial);
  const [adding, setAdding] = useState(false);
  return (
    <section className={box} aria-labelledby="slides-h">
      <h2 id="slides-h" className="text-lg font-extrabold text-ink">Slider</h2>
      <p className="mt-1 text-sm text-muted">The big banners at the top of the homepage. With no slides the shop shows a plain default banner.</p>
      <div className="mt-4 space-y-3">
        {banners.map((b) => (
          <details key={b.id} className="rounded-card border border-line p-3">
            <summary className="flex cursor-pointer items-center justify-between gap-3 text-sm font-semibold text-ink">
              <span className="line-clamp-1">{b.title}</span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${b.isActive ? "bg-green-50 text-green-800" : "bg-surface text-muted"}`}>{b.isActive ? "On" : "Off"}</span>
            </summary>
            <div className="mt-4">
              <BannerEditor banner={b} order={b.sortOrder} onSaved={(nb) => setBanners((list) => list.map((x) => (x.id === nb.id ? nb : x)).sort((a, c) => a.sortOrder - c.sortOrder || a.id - c.id))} onDeleted={() => setBanners((list) => list.filter((x) => x.id !== b.id))} />
            </div>
          </details>
        ))}
        {banners.length === 0 && !adding && <p className="rounded-control bg-surface p-4 text-center text-sm text-muted">No slides yet.</p>}
        {adding ? (
          <div className="rounded-card border border-brand-600 p-4">
            <p className="mb-3 text-sm font-semibold text-ink">New slide</p>
            <BannerEditor banner={null} order={banners.length + 1} onSaved={(nb) => { setBanners((list) => [...list, nb]); setAdding(false); }} onCancel={() => setAdding(false)} />
          </div>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="btn btn-outline min-h-11">Add a slide</button>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Text content

function setIn<T>(root: T, path: string[], value: unknown): T {
  if (path.length === 0) return value as T;
  const [head, ...rest] = path;
  const copy: unknown = Array.isArray(root) ? [...(root as unknown[])] : { ...(root as Record<string, unknown>) };
  (copy as Record<string, unknown>)[head] = setIn((root as Record<string, unknown>)[head], rest, value);
  return copy as T;
}

function ContentEditor({ initial }: { initial: HomeContent }) {
  const [draft, setDraft] = useState<HomeContent>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const put = (path: string, value: unknown) => setDraft((d) => setIn(d, path.split("."), value));
  const err = (path: string) => errors[path];

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const { status, data } = await adminFetch<{ content?: HomeContent }>("/api/admin/home", { method: "PUT", body: draft });
      if (status === 200 && data?.ok) {
        setErrors({});
        setMessage({ kind: "ok", text: "Saved. The homepage now shows this." });
      } else {
        setErrors(data?.fieldErrors ?? {});
        setMessage({ kind: "error", text: data?.error?.message ?? "We could not save that. Please try again." });
      }
    } catch {
      setMessage({ kind: "error", text: "We could not reach the server. Please check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  const t = (path: string, label: string, value: string, hint?: string) => (
    <Field label={label} error={err(path)} hint={hint}>
      <input value={value} onChange={(e) => put(path, e.target.value)} className={inputClass} />
    </Field>
  );

  const featureList = (base: "benefits" | "why", items: FeatureItem[]) => (
    <div className="space-y-3">
      {items.map((item, i) => (
        <div key={i} className="space-y-3 rounded-card border border-line p-3">
          <div className="flex flex-wrap items-center gap-3">
            <IconSelect value={item.icon} onChange={(v) => put(`${base}.items.${i}.icon`, v)} />
            <button type="button" onClick={() => put(`${base}.items`, items.filter((_, k) => k !== i))} className="text-sm font-semibold text-danger underline">Remove</button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {t(`${base}.items.${i}.title`, "Title", item.title)}
            {t(`${base}.items.${i}.text`, "Text under the title", item.text)}
            {t(`${base}.items.${i}.href`, "Link (optional)", item.href ?? "", "/delivery or https://...")}
          </div>
        </div>
      ))}
      {items.length < 6 && <button type="button" onClick={() => put(`${base}.items`, [...items, { icon: "star", title: "", text: "", href: null }])} className="btn btn-outline min-h-10 px-4 text-sm">Add an item</button>}
    </div>
  );

  const a = draft.announcement;
  return (
    <div className="space-y-5">
      <section className={`${box} space-y-4`} aria-labelledby="ann-h">
        <h2 id="ann-h" className="text-lg font-extrabold text-ink">Announcement bar</h2>
        <p className="text-sm text-muted">The thin strip above the header. On a phone it shows the first two messages and the first link.</p>
        <Toggle label="Show the announcement bar" checked={a.enabled} onChange={(v) => put("announcement.enabled", v)} />
        <p className="text-sm font-semibold text-ink">Messages</p>
        {a.items.map((item, i) => (
          <div key={i} className="flex flex-wrap items-end gap-3">
            <IconSelect value={item.icon} onChange={(v) => put(`announcement.items.${i}.icon`, v)} />
            <div className="min-w-[12rem] flex-1">{t(`announcement.items.${i}.text`, "Text", item.text)}</div>
            <button type="button" onClick={() => put("announcement.items", a.items.filter((_, k) => k !== i))} className="pb-3 text-sm font-semibold text-danger underline">Remove</button>
          </div>
        ))}
        {a.items.length < 6 && <button type="button" onClick={() => put("announcement.items", [...a.items, { icon: "star", text: "" }])} className="btn btn-outline min-h-10 px-4 text-sm">Add a message</button>}
        <p className="pt-2 text-sm font-semibold text-ink">Links (right side)</p>
        {a.links.map((link, i) => (
          <div key={i} className="flex flex-wrap items-end gap-3">
            <IconSelect value={link.icon} onChange={(v) => put(`announcement.links.${i}.icon`, v)} />
            <div className="min-w-[9rem] flex-1">{t(`announcement.links.${i}.label`, "Label", link.label)}</div>
            <div className="min-w-[9rem] flex-1">{t(`announcement.links.${i}.href`, "Link", link.href, "/track or https://...")}</div>
            <button type="button" onClick={() => put("announcement.links", a.links.filter((_, k) => k !== i))} className="pb-3 text-sm font-semibold text-danger underline">Remove</button>
          </div>
        ))}
        {a.links.length < 6 && <button type="button" onClick={() => put("announcement.links", [...a.links, { icon: "star", label: "", href: "/" }])} className="btn btn-outline min-h-10 px-4 text-sm">Add a link</button>}
      </section>

      <section className={`${box} space-y-4`} aria-labelledby="ben-h">
        <h2 id="ben-h" className="text-lg font-extrabold text-ink">Shopping benefits</h2>
        <p className="text-sm text-muted">The strip under the slider (desktop only). Only write what is true for your shop today.</p>
        <Toggle label="Show shopping benefits" checked={draft.benefits.enabled} onChange={(v) => put("benefits.enabled", v)} />
        {featureList("benefits", draft.benefits.items)}
      </section>

      <section className={`${box} space-y-4`} aria-labelledby="offer-h">
        <h2 id="offer-h" className="text-lg font-extrabold text-ink">Special offer banner</h2>
        <Toggle label="Show the special offer banner" checked={draft.offer.enabled} onChange={(v) => put("offer.enabled", v)} />
        <div className="grid gap-4 sm:grid-cols-2">
          {t("offer.label", "Small title", draft.offer.label)}
          {t("offer.title", "Headline", draft.offer.title, "For example: Get up to 70% OFF")}
          {t("offer.text", "Line under the headline", draft.offer.text)}
          {t("offer.ctaLabel", "Button text", draft.offer.ctaLabel)}
          {t("offer.ctaHref", "Button link", draft.offer.ctaHref, "/deals or https://...")}
        </div>
        <ImageField label="Picture (optional)" value={draft.offer.imageUrl ?? ""} onChange={(v) => put("offer.imageUrl", v || null)} error={err("offer.imageUrl")} hint="With no picture, a gift box is drawn." />
      </section>

      <section className={`${box} space-y-4`} aria-labelledby="flash-h">
        <h2 id="flash-h" className="text-lg font-extrabold text-ink">Flash deals</h2>
        <p className="text-sm text-muted">Shown on the homepage only while the end time is in the future and at least one product is marked &ldquo;Flash deal&rdquo; in Products.</p>
        <Toggle label="Show flash deals" checked={draft.flash.enabled} onChange={(v) => put("flash.enabled", v)} />
        <div className="grid gap-4 sm:grid-cols-2">
          {t("flash.title", "Title", draft.flash.title)}
          {t("flash.subtitle", "Line under the title", draft.flash.subtitle)}
          <Field label="Ends at (Bangladesh time)" error={err("flash.endsAt")} hint="The countdown runs to this time.">
            <input type="datetime-local" value={toDhakaInput(draft.flash.endsAt)} onChange={(e) => put("flash.endsAt", fromDhakaInput(e.target.value) || null)} className={inputClass} />
          </Field>
        </div>
      </section>

      <section className={`${box} space-y-4`} aria-labelledby="why-h">
        <h2 id="why-h" className="text-lg font-extrabold text-ink">Why choose us</h2>
        <Toggle label="Show this section" checked={draft.why.enabled} onChange={(v) => put("why.enabled", v)} />
        {t("why.title", "Section title", draft.why.title)}
        {featureList("why", draft.why.items)}
      </section>

      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      <div className="sticky bottom-3 z-10">
        <button type="button" disabled={busy} onClick={save} className="btn btn-primary min-h-12 w-full shadow-pop disabled:opacity-60 sm:w-auto">{busy ? "Saving..." : "Save homepage text"}</button>
      </div>
    </div>
  );
}

export default function AdminHome() {
  const { state, reload } = useAdminResource<Loaded>("/api/admin/home");
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Homepage</h1>
      <p className="text-sm text-muted">Everything on the shop&apos;s homepage that is not a product. Ratings, flash deals and best sellers are set per product in <a href="/admin/products" className="font-semibold text-brand-700 underline">Products</a>.</p>
      {state.status === "error" && (
        <p role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-red-50 p-3 text-sm text-danger">
          <span>{state.message}</span>
          <button type="button" onClick={reload} className="font-semibold underline">Try again</button>
        </p>
      )}
      {!state.data && state.status !== "error" && <div className="skeleton h-48 w-full" aria-busy="true" />}
      {state.data && (
        <>
          <SlidesSection initial={state.data.banners} />
          <ContentEditor initial={state.data.content} />
        </>
      )}
    </div>
  );
}
