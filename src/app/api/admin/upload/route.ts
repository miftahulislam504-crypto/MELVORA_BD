import { adminFail, adminRoute } from "@/lib/admin-auth";
import { json } from "@/lib/http";
import { sniffImage } from "@/lib/image-sniff";

export const dynamic = "force-dynamic";

const BUCKET = "site-media";
const MAX_BYTES = 2_500_000;

/** Upload a homepage picture (JPEG, PNG or WebP, at most 2.5 MB) and return its public address. */
export const POST = adminRoute(async (request, { db }) => {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BYTES + 100_000) return adminFail(413, "too_large", "That picture is too big. The limit is 2.5 MB.");
  let file: File | null = null;
  try {
    const entry = (await request.formData()).get("file");
    file = entry instanceof File ? entry : null;
  } catch {
    return adminFail(400, "invalid_request", "Invalid request.");
  }
  if (!file) return adminFail(400, "invalid_request", "Choose a picture to upload.");
  if (file.size === 0 || file.size > MAX_BYTES) return adminFail(413, "too_large", "That picture is too big. The limit is 2.5 MB.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  // The type is read from the file's own first bytes, not from its name or what the browser claims.
  const kind = sniffImage(bytes);
  if (!kind) return adminFail(415, "unsupported", "Only JPEG, PNG or WebP pictures can be uploaded.");

  const path = `home/${crypto.randomUUID()}.${kind.ext}`;
  const { error } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: kind.type, cacheControl: "31536000", upsert: false });
  if (error) {
    console.error("[admin] upload failed:", error.message);
    return adminFail(503, "setup_needed", "The picture could not be saved. Run supabase/migrations/0011_homepage.sql in Supabase (it creates the site-media storage bucket).");
  }
  return json({ ok: true, url: db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl }, 201);
});
