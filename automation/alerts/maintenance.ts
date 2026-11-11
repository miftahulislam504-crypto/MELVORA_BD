/**
 * Clean-up of data that only grows (runs with the alerts job, every 3 hours):
 * pictures of old finished social posts are removed from Storage first, then the database function maintenance_prune
 * deletes old rows (AI logs 30 days, sync runs and finished social posts 90 days, expired rate-limit counters).
 */
import type { Db } from "../lib/supabase";

export const SOCIAL_BUCKET = "social-creatives";
export const SOCIAL_KEEP_DAYS = 90;

/** "https://x.supabase.co/storage/v1/object/public/social-creatives/2026-08/abc.jpg" -> "2026-08/abc.jpg" (null when it is not a picture of ours). */
export function storagePathOf(imageUrl: string | null | undefined): string | null {
  if (!imageUrl) return null;
  const marker = `/object/public/${SOCIAL_BUCKET}/`;
  const at = imageUrl.indexOf(marker);
  if (at === -1) return null;
  const path = decodeURIComponent(imageUrl.slice(at + marker.length).split("?")[0]);
  return path && !path.includes("..") && !path.startsWith("/") ? path : null;
}

export interface MaintenanceReport {
  imagesRemoved: number;
  pruned: Record<string, number> | null;
  problems: string[];
}

export async function runMaintenance(db: Db): Promise<MaintenanceReport> {
  const report: MaintenanceReport = { imagesRemoved: 0, pruned: null, problems: [] };

  const cutoff = new Date(Date.now() - SOCIAL_KEEP_DAYS * 86_400_000).toISOString();
  const old = await db.from("social_posts").select("image_url").in("status", ["posted", "failed", "skipped"]).lt("created_at", cutoff).not("image_url", "is", null).limit(500);
  if (old.error) {
    report.problems.push(`could not list old pictures: ${old.error.message}`);
  } else {
    const paths = [...new Set((old.data ?? []).map((row) => storagePathOf((row as { image_url: string | null }).image_url)).filter((p): p is string => p !== null))];
    if (paths.length > 0) {
      const removed = await db.storage.from(SOCIAL_BUCKET).remove(paths);
      if (removed.error) report.problems.push(`could not remove pictures: ${removed.error.message}`);
      else report.imagesRemoved = removed.data?.length ?? 0;
    }
  }

  const pruned = await db.rpc("maintenance_prune");
  if (pruned.error) report.problems.push(`clean-up failed: ${pruned.error.message}`);
  else report.pruned = pruned.data as Record<string, number>;
  return report;
}

export function formatMaintenance(report: MaintenanceReport): string {
  const counts = report.pruned ? Object.entries(report.pruned).map(([k, v]) => `${k} ${v}`).join(", ") : "not done";
  return `Clean-up: ${counts}; ${report.imagesRemoved} old pictures removed${report.problems.length ? `; problems: ${report.problems.join("; ")}` : ""}.`;
}
