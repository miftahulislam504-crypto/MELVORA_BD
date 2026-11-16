import { applyDropbazarEvent } from "@/lib/dropbazar-actions";
import { verifyDropbazarSignature } from "@/lib/dropbazar-webhook";
import { json } from "@/lib/http";
import { getAdminClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 256 * 1024;

/**
 * DropbazarBD calls this on every order change: a signed POST (X-Webhook-Signature) with a delivery id (X-Webhook-Id).
 * Nothing is accepted without DROPBAZAR_WEBHOOK_SECRET, and nothing with a wrong signature.
 * A delivery that fails here (database down) gets a 500, so DropbazarBD sends it again; one already handled is answered 200 and skipped.
 */
export async function POST(request: Request) {
  const secret = process.env.DROPBAZAR_WEBHOOK_SECRET;
  if (!secret) return json({ ok: false }, 503);

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) return json({ ok: false }, 413);
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json({ ok: false }, 413);

  if (!(await verifyDropbazarSignature(raw, request.headers.get("x-webhook-signature"), secret))) return json({ ok: false }, 401);

  let payload: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return json({ ok: false }, 400);
    payload = parsed as Record<string, unknown>;
  } catch {
    return json({ ok: false }, 400);
  }

  const webhookId = (request.headers.get("x-webhook-id") ?? String(payload.delivery_id ?? "")).trim().slice(0, 200);
  const event = typeof payload.event === "string" ? payload.event.slice(0, 100) : "unknown";

  try {
    const db = getAdminClient();
    const { data: supplier, error: supplierError } = await db.from("suppliers").select("id").eq("slug", "dropbazar").maybeSingle();
    if (supplierError || !supplier) throw new Error(`suppliers: ${supplierError?.message ?? "DropbazarBD is not in the suppliers table"}`);

    if (webhookId) {
      const seen = await db.from("supplier_webhook_events").select("webhook_id").eq("supplier_id", supplier.id).eq("webhook_id", webhookId).maybeSingle();
      if (seen.error) throw new Error(`webhook events: ${seen.error.message}`);
      if (seen.data) return json({ ok: true, duplicate: true });
    }

    const outcome = await applyDropbazarEvent(db, payload);

    // Remembered only after the work succeeded, so a delivery that failed halfway is processed again when it is retried.
    if (webhookId) {
      const saved = await db.from("supplier_webhook_events").upsert({ supplier_id: supplier.id, webhook_id: webhookId, event, outcome: outcome.slice(0, 300) }, { onConflict: "supplier_id,webhook_id" });
      if (saved.error) console.error("[dropbazar webhook] could not remember delivery:", saved.error.message);
    }
    return json({ ok: true, outcome });
  } catch (error) {
    console.error("[dropbazar webhook] failed:", error instanceof Error ? error.message : error);
    return json({ ok: false }, 500);
  }
}
