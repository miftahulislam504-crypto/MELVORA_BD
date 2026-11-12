import "server-only";
import { cache } from "react";
import { DEFAULT_BANNER, DEFAULT_HOME, liveBanners, parseHomeContent, toBanner, type HomeBanner, type HomeContent } from "./home-content";
import { getPublicClient } from "./supabase";

/**
 * Homepage content for the storefront: text from app_settings ("home") and the slider banners (home_banners).
 * Reads with the public key. Anything missing, unreadable or not installed yet (migration 0011) gives the built-in defaults,
 * so the homepage always renders.
 */

export interface HomeData {
  content: HomeContent;
  /** Always at least one slide. `custom` is false when these are the built-in defaults. */
  banners: HomeBanner[];
  custom: boolean;
}

const configured = () => Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export const getHomeData = cache(async (): Promise<HomeData> => {
  const fallback: HomeData = { content: DEFAULT_HOME, banners: [DEFAULT_BANNER], custom: false };
  if (!configured()) return fallback;
  try {
    const db = getPublicClient();
    const [settings, banners] = await Promise.all([
      db.from("app_settings").select("value").eq("key", "home").maybeSingle(),
      db.from("home_banners").select("id, badge, title, highlight, subtitle, image_url, cta_label, cta_href, cta2_label, cta2_href, sort_order, is_active, starts_at, ends_at").eq("is_active", true).order("sort_order").order("id").limit(12),
    ]);
    // Table or row not there yet: not worth a log line. A real failure is.
    if (settings.error && settings.error.code !== "42P01" && settings.error.code !== "PGRST205") console.error(`[home] settings: ${settings.error.message}`);
    if (banners.error && banners.error.code !== "42P01" && banners.error.code !== "PGRST205") console.error(`[home] banners: ${banners.error.message}`);
    const content = settings.data ? parseHomeContent((settings.data as { value: unknown }).value) : DEFAULT_HOME;
    const rows = banners.error ? [] : ((banners.data ?? []) as unknown[]).map(toBanner).filter((b): b is HomeBanner => b !== null);
    const live = liveBanners(rows);
    return live.length > 0 ? { content, banners: live, custom: true } : { content, banners: [DEFAULT_BANNER], custom: false };
  } catch (error) {
    console.error("[home] failed:", error instanceof Error ? error.message : error);
    return fallback;
  }
});
