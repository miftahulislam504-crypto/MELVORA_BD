import type { Db } from "../lib/supabase";

export const BUCKET = "product-images";

/** Build the full supplier URL from a relative path. Each path segment is encoded (file names can contain spaces). */
export function absoluteImageUrl(baseUrl: string, path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = baseUrl.replace(/\/+$/, "");
  const encoded = path
    .replace(/^\/+/, "")
    .split("/")
    .map((segment) => encodeURIComponent(decodeURIComponentSafe(segment)))
    .join("/");
  return `${base}/${encoded}`;
}

function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

async function download(url: string, maxBytes = 8 * 1024 * 1024): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { Accept: "image/*" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new Error("image too large");
  return buf;
}

/** One 900px WebP for the gallery and one 400px WebP for product cards. */
export async function makeWebp(input: Buffer): Promise<{ main: Buffer; thumb: Buffer }> {
  const sharp = (await import("sharp")).default;
  const base = sharp(input, { failOn: "none" }).rotate();
  const [main, thumb] = await Promise.all([
    base.clone().resize({ width: 900, withoutEnlargement: true }).webp({ quality: 74 }).toBuffer(),
    base.clone().resize({ width: 400, withoutEnlargement: true }).webp({ quality: 70 }).toBuffer(),
  ]);
  return { main, thumb };
}

export interface PendingImage {
  id: number;
  product_id: string;
  source_url: string | null;
  url: string;
  sort_order: number;
  mirror_attempts: number;
}

export interface MirrorStats {
  mirrored: number;
  failed: number;
}

/** Download, convert and upload pending images (up to `budget`), then point the rows at our own copies. */
export async function mirrorImages(db: Db, pending: PendingImage[], concurrency = 5): Promise<MirrorStats> {
  const stats: MirrorStats = { mirrored: 0, failed: 0 };
  let cursor = 0;

  async function worker() {
    while (cursor < pending.length) {
      const img = pending[cursor++];
      try {
        const original = await download(img.url);
        const { main, thumb } = await makeWebp(original);
        const mainPath = `p/${img.product_id}/${img.id}.webp`;
        const thumbPath = `p/${img.product_id}/${img.id}-thumb.webp`;
        const opts = { contentType: "image/webp", upsert: true, cacheControl: "31536000" };
        const a = await db.storage.from(BUCKET).upload(mainPath, main, opts);
        if (a.error) throw new Error(a.error.message);
        const b = await db.storage.from(BUCKET).upload(thumbPath, thumb, opts);
        if (b.error) throw new Error(b.error.message);
        const mainUrl = db.storage.from(BUCKET).getPublicUrl(mainPath).data.publicUrl;
        const thumbUrl = db.storage.from(BUCKET).getPublicUrl(thumbPath).data.publicUrl;
        const { error } = await db.from("product_images").update({ url: mainUrl, thumb_url: thumbUrl, is_mirrored: true }).eq("id", img.id);
        if (error) throw new Error(error.message);
        if (img.sort_order === 0) {
          await db.from("products").update({ thumbnail_url: thumbUrl }).eq("id", img.product_id);
        }
        stats.mirrored++;
      } catch {
        stats.failed++; // keeps the supplier URL as a fallback; retried on later runs, up to 3 attempts
        await db.from("product_images").update({ mirror_attempts: img.mirror_attempts + 1 }).eq("id", img.id);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, worker));
  return stats;
}
