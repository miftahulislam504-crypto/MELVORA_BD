import { NextResponse } from "next/server";
import { siteConfig } from "@/lib/config";
import { integrationStatus } from "@/lib/env";
import { buildHealth, maySeeHealthDetail } from "@/lib/health";
import { getAdminClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/** Can the server reach the database right now? One tiny read. */
async function databaseUp(): Promise<boolean> {
  if (!integrationStatus().supabase) return false;
  try {
    const { error } = await getAdminClient().from("app_settings").select("key").limit(1);
    return !error;
  } catch {
    return false;
  }
}

/** Latest finished supplier sync (kind, status, time). Never returns error text or keys. */
async function lastSync() {
  try {
    const { data } = await getAdminClient()
      .from("sync_runs")
      .select("kind, status, finished_at, products_seen")
      .neq("status", "running")
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
    return data ?? null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const up = await databaseUp();
  const detailed = maySeeHealthDetail(request.headers.get("authorization"), process.env.HEALTH_TOKEN);
  const answer = buildHealth({
    databaseUp: up,
    time: new Date(),
    detail: detailed ? { app: siteConfig.name, phase: 8, integrations: integrationStatus(), lastSync: up ? await lastSync() : null } : null,
  });
  return NextResponse.json(answer.body, { status: answer.status, headers: { "Cache-Control": "no-store" } });
}
