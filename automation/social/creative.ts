import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement as h, type CSSProperties, type ReactNode } from "react";
import satori from "satori";
import sharp from "sharp";
import { formatPrice } from "../../src/lib/format";
import { SIZE_PX, type CreativeSize } from "../../src/lib/social/types";

/**
 * The picture for a post, drawn from code (no AI, free): the brand colour, the supplier photo on a white card, a discount
 * badge, the price, and "cash on delivery". Satori draws the layout as an image (text becomes outlines, so it looks the same
 * on any machine, Bengali included) and sharp saves it as a JPEG (Instagram accepts JPEG only).
 */

const BRAND = "MELVORA BD";

/** The white logo (public/brand/logo-white.svg) as a data address, so Satori draws it as a picture. Falls back to the plain name if the file is missing. */
function logoDataUri(): string | null {
  try {
    const svg = readFileSync(join(process.cwd(), "public", "brand", "logo-white.svg"));
    return `data:image/svg+xml;base64,${svg.toString("base64")}`;
  } catch {
    return null;
  }
}
const LOGO_RATIO = 264 / 38;
const GREEN = "#001D6B";
const GREEN_DARK = "#000F3A";
const ACCENT = "#F5B301";
const SOFT = "#D5DCF2";

export interface CreativeInput {
  size: CreativeSize;
  name: string;
  price: number;
  /** The struck-through price. Pass it only when the discount may be shown. */
  compareAtPrice: number | null;
  /** The discount badge. Pass it only when the discount may be shown. */
  discountPercent: number | null;
  /** Shown top right, for example "melvora.example". Empty hides it. */
  siteHost: string;
  /** The supplier photo, any format sharp reads. */
  photo: Buffer;
  /** Cut this share (0-15) off every edge of the photo before placing it: for a watermark at an edge. */
  cropEdgesPercent?: number;
}

type FontSpec = { name: string; data: Buffer; weight: 600 | 800; style: "normal" };
let fontCache: FontSpec[] | null = null;

/** The fonts ship with the @fontsource packages (static .woff, which Satori reads). Loaded once. */
function loadFonts(): FontSpec[] {
  if (fontCache) return fontCache;
  const root = process.env.FONT_ROOT || join(process.cwd(), "node_modules", "@fontsource");
  const read = (pkg: string, file: string) => readFileSync(join(root, pkg, "files", file));
  fontCache = [
    { name: "Inter", data: read("inter", "inter-latin-600-normal.woff"), weight: 600, style: "normal" },
    { name: "Inter", data: read("inter", "inter-latin-800-normal.woff"), weight: 800, style: "normal" },
    { name: "Noto Sans Bengali", data: read("noto-sans-bengali", "noto-sans-bengali-bengali-600-normal.woff"), weight: 600, style: "normal" },
    { name: "Noto Sans Bengali", data: read("noto-sans-bengali", "noto-sans-bengali-bengali-800-normal.woff"), weight: 800, style: "normal" },
  ];
  return fontCache;
}

const FAMILY = "Inter, Noto Sans Bengali";

const el = (type: string, style: CSSProperties, ...children: ReactNode[]): ReactNode => h(type, { style: { display: "flex", boxSizing: "border-box", ...style } }, ...children);

/** Shorten a long product name at a word boundary. */
export function shortName(name: string, max = 64): string {
  const clean = name.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** The photo as a JPEG that fits the card: edges cropped if asked, flattened on white, at most 1100 px. */
async function preparePhoto(photo: Buffer, cropEdgesPercent: number): Promise<{ dataUri: string; width: number; height: number }> {
  let image = sharp(photo, { failOn: "none" }).rotate();
  const meta = await image.metadata();
  const w = meta.width ?? 0;
  const hgt = meta.height ?? 0;
  if (w < 16 || hgt < 16) throw new Error("the photo is too small to use");
  if (cropEdgesPercent > 0) {
    const dx = Math.round((w * cropEdgesPercent) / 100);
    const dy = Math.round((hgt * cropEdgesPercent) / 100);
    image = sharp(await image.extract({ left: dx, top: dy, width: w - 2 * dx, height: hgt - 2 * dy }).toBuffer());
  }
  const { data, info } = await image.flatten({ background: "#ffffff" }).resize({ width: 1100, height: 1100, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer({ resolveWithObject: true });
  return { dataUri: `data:image/jpeg;base64,${data.toString("base64")}`, width: info.width, height: info.height };
}

/** Measurements for each shape. The photo card gets whatever height is left. */
const LAYOUT: Record<CreativeSize, { pad: number; header: number; panel: number; price: number; name: number; chip: number; badge: number }> = {
  "1:1": { pad: 44, header: 56, panel: 200, price: 84, name: 30, chip: 28, badge: 40 },
  "4:5": { pad: 48, header: 70, panel: 250, price: 100, name: 34, chip: 30, badge: 46 },
  "9:16": { pad: 52, header: 80, panel: 330, price: 116, name: 40, chip: 34, badge: 52 },
};

/** Draw the picture. Returns a JPEG. Throws if the photo cannot be read. */
export async function renderCreative(input: CreativeInput): Promise<Buffer> {
  const { width, height } = SIZE_PX[input.size];
  const L = LAYOUT[input.size];
  const gap = 22;
  const innerW = width - L.pad * 2;
  const cardH = height - L.pad * 2 - L.header - L.panel - gap * 2;
  const photo = await preparePhoto(input.photo, input.cropEdgesPercent ?? 0);

  // The photo is shown whole, never cropped by the card ("contain"), centred on white.
  const scale = Math.min((innerW - 40) / photo.width, (cardH - 40) / photo.height);
  const imgW = Math.round(photo.width * scale);
  const imgH = Math.round(photo.height * scale);

  const logo = logoDataUri();
  const header = el(
    "div",
    { width: innerW, height: L.header, alignItems: "center", justifyContent: "space-between", color: "#FFFFFF", fontFamily: FAMILY },
    logo
      ? h("img", { src: logo, width: Math.round(L.header * 0.62 * LOGO_RATIO), height: Math.round(L.header * 0.62), alt: BRAND })
      : el("div", { fontSize: L.header * 0.62, fontWeight: 800, letterSpacing: -0.5 }, BRAND),
    input.siteHost ? el("div", { fontSize: L.header * 0.4, fontWeight: 600, color: SOFT }, input.siteHost) : null,
  );

  const card = el(
    "div",
    { position: "relative", width: innerW, height: cardH, background: "#FFFFFF", borderRadius: 40, alignItems: "center", justifyContent: "center", overflow: "hidden" },
    h("img", { src: photo.dataUri, width: imgW, height: imgH, style: { width: imgW, height: imgH } }),
    input.discountPercent
      ? el("div", { position: "absolute", top: 26, left: 26, background: ACCENT, color: GREEN_DARK, fontFamily: FAMILY, fontWeight: 800, fontSize: L.badge, padding: "10px 26px", borderRadius: 999 }, `${input.discountPercent}% OFF`)
      : null,
  );

  const priceRow = el(
    "div",
    { alignItems: "flex-end", fontFamily: FAMILY },
    el("div", { fontSize: L.price, fontWeight: 800, color: "#FFFFFF", lineHeight: 1 }, formatPrice(input.price)),
    input.compareAtPrice && input.discountPercent ? el("div", { fontSize: L.price * 0.42, fontWeight: 600, color: "#9FB1E3", textDecoration: "line-through", marginLeft: 22, marginBottom: 6 }, formatPrice(input.compareAtPrice)) : null,
  );

  const panel = el(
    "div",
    { width: innerW, height: L.panel, background: "rgba(255,255,255,0.12)", borderRadius: 36, padding: "0 36px", alignItems: "center", justifyContent: "space-between", fontFamily: FAMILY },
    el("div", { flexDirection: "column", justifyContent: "center", maxWidth: innerW * 0.58 }, el("div", { fontSize: L.name, fontWeight: 600, color: SOFT, marginBottom: 12, lineHeight: 1.25 }, shortName(input.name)), priceRow),
    el(
      "div",
      { flexDirection: "column", alignItems: "flex-end" },
      el("div", { background: ACCENT, color: GREEN_DARK, fontWeight: 800, fontSize: L.chip, padding: "14px 26px", borderRadius: 999 }, "ক্যাশ অন ডেলিভারি"),
      el("div", { color: SOFT, fontWeight: 600, fontSize: L.chip * 0.82, marginTop: 14 }, "সারা বাংলাদেশে ডেলিভারি"),
    ),
  );

  const root = el("div", { width, height, flexDirection: "column", justifyContent: "space-between", padding: L.pad, background: `linear-gradient(160deg, ${GREEN} 0%, ${GREEN_DARK} 100%)` }, header, card, panel);

  const svg = await satori(root, { width, height, fonts: loadFonts() });
  return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();
}
