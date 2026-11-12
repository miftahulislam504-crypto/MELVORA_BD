import { createHash } from "node:crypto";
import type { ProductContent } from "../../src/lib/ai/product-content";
import type { Db } from "../lib/supabase";
import type { SeoCandidate, SeoStore } from "./pipeline";

const QUEUE_COLUMNS = "id, slug, name, product_code, description_html, thumbnail_url, category_name, source_hash, seo_attempts, seo_failed_hash";

/** Same value the database makes with md5(name || E'\n' || coalesce(description_html, '')). */
export const sourceHash = (name: string, descriptionHtml: string | null): string => createHash("md5").update(`${name}\n${descriptionHtml ?? ""}`, "utf8").digest("hex");

function fail(what: string, error: { message: string } | null): void {
  if (error) throw new Error(`${what}: ${error.message}`);
}

export function supabaseSeoStore(db: Db): SeoStore {
  return {
    async candidates(limit, product) {
      if (product) {
        if (!/^[A-Za-z0-9._-]+$/.test(product)) throw new Error("--product must be an address name or a product code (letters, digits, . _ -)");
        // A named product is written again even if it already has content.
        const { data, error } = await db
          .from("products")
          .select("id, slug, name, product_code, description_html, thumbnail_url, seo_attempts, seo_failed_hash, categories(name)")
          .or(`slug.eq.${product},product_code.eq.${product}`)
          .limit(1);
        fail("Reading the product", error);
        return ((data ?? []) as unknown as (Omit<SeoCandidate, "category_name" | "source_hash"> & { categories: { name: string } | { name: string }[] | null })[]).map((row) => {
          const { categories, ...rest } = row;
          const category = Array.isArray(categories) ? categories[0] : categories;
          return { ...rest, category_name: category?.name ?? null, source_hash: sourceHash(row.name, row.description_html) };
        });
      }
      const { data, error } = await db
        .from("seo_content_queue")
        .select(QUEUE_COLUMNS)
        .order("in_stock", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(limit);
      fail("Reading the work list (is migration 0012 run?)", error);
      return (data ?? []) as unknown as SeoCandidate[];
    },

    async saveContent(id: string, content: ProductContent, meta) {
      const { error } = await db
        .from("products")
        .update({
          seo_title: content.title,
          seo_meta_description: content.meta_description,
          seo_description_en: content.description_en,
          seo_description_bn: content.description_bn,
          seo_source_hash: meta.hash,
          seo_generated_at: new Date().toISOString(),
          seo_provider: meta.provider.slice(0, 120),
          seo_attempts: 0,
          seo_failed_hash: null,
          seo_last_error: null,
        })
        .eq("id", id);
      fail("Saving the content", error);
    },

    async markFailed(candidate, error) {
      const sameText = candidate.seo_failed_hash === candidate.source_hash;
      const { error: dbError } = await db
        .from("products")
        .update({ seo_attempts: sameText ? candidate.seo_attempts + 1 : 1, seo_failed_hash: candidate.source_hash, seo_last_error: error.slice(0, 300) })
        .eq("id", candidate.id);
      fail("Saving the failure", dbError);
    },

    async resetFailures() {
      const { error } = await db.from("products").update({ seo_attempts: 0 }).gte("seo_attempts", 3);
      fail("Resetting failures", error);
    },
  };
}
