import sharp from "sharp";
import type { ImagePart } from "../../src/lib/ai/types";

/** The product's main photo, shrunk to 768 px, as base64 for a model that can see pictures. Null when there is no usable photo: the text alone is then used. */
export async function loadProductImage(url: string | null, fetchImpl: typeof fetch = fetch): Promise<ImagePart | null> {
  if (!url || !/^https:\/\//i.test(url)) return null;
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(15_000), headers: { Accept: "image/*" } });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 8 * 1024 * 1024) return null;
    const jpeg = await sharp(buf).rotate().resize({ width: 768, height: 768, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
    return { mimeType: "image/jpeg", data: jpeg.toString("base64") };
  } catch {
    return null;
  }
}
