import type { FetchLike } from "../../src/lib/social/types";

const MAX_BYTES = 8 * 1024 * 1024;

/** Download a product photo for the creative. Only http(s), only images, at most 8 MB, at most 20 seconds. */
export async function downloadPhoto(url: string, fetchImpl: FetchLike = (u, init) => fetch(u, init)): Promise<Buffer> {
  if (!/^https?:\/\//i.test(url)) throw new Error("the photo address is not http(s)");
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(20_000), headers: { Accept: "image/*" } });
  if (!response.ok) throw new Error(`photo download failed: HTTP ${response.status}`);
  const type = response.headers.get("content-type") ?? "";
  if (type && !/^image\//i.test(type)) throw new Error(`the photo address returned ${type.split(";")[0]}, not an image`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length === 0) throw new Error("the photo is empty");
  if (bytes.length > MAX_BYTES) throw new Error("the photo is larger than 8 MB");
  return bytes;
}
