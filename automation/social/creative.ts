import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement as h, type CSSProperties, type ReactNode } from "react";
import satori from "satori";
import sharp from "sharp";
import { formatPrice } from "../../src/lib/format";
import { SIZE_PX, type CreativeSize } from "../../src/lib/social/types";

/**
 * The picture for a post, drawn from code (no AI, free). A light, clean poster in the brand colours:
 * logo and site address on top, category tag and a big product name, the supplier photo on a white card with soft rings
 * behind it, up to four short feature pills taken from the product description, a round discount badge, a price pill
 * (old price struck through, new price big), an "order now" button, and a strip of four things that are true for every
 * order (cash on delivery, delivery all over Bangladesh, order tracking, WhatsApp support).
 *
 * Satori draws the layout as an image (text becomes outlines, so it looks the same on any machine, Bengali included)
 * and sharp saves it as a JPEG (Instagram accepts JPEG only). Fonts: Inter + Noto Sans Bengali always; if Poppins and
 * Hind Siliguri are installed (npm i @fontsource/poppins @fontsource/hind-siliguri) they are used automatically.
 */

const BRAND = "MELVORA BD";

const NAVY = "#001D6B";
const NAVY_DARK = "#000F3A";
const ACCENT = "#F5B301";
const INK = "#0B1B4D";
const MUTED = "#5C6A99";
const LINE = "rgba(0,29,107,0.12)";
const WHITE = "#FFFFFF";

/** The four trust items at the bottom. Only things that are true for every order (see config/policies.json). Top line bold, bottom line light. */
const TRUST: { icon: IconName; top: string; bottom: string }[] = [
  { icon: "cash", top: "ক্যাশ অন", bottom: "ডেলিভারি" },
  { icon: "truck", top: "সারা দেশে", bottom: "ডেলিভারি" },
  { icon: "pin", top: "অর্ডার", bottom: "ট্র্যাকিং" },
  { icon: "chat", top: "WhatsApp", bottom: "সাপোর্ট" },
];

const CTA_TEXT = "এখনই অর্ডার করুন";
const PRICE_LABEL = "মাত্র";

/* ------------------------------------------------------------------ icons */

type IconName = "check" | "cash" | "truck" | "pin" | "chat" | "arrow";

const ICON_PATHS: Record<IconName, string> = {
  check: `<path d="M5 12.5l4.5 4.5L19 7.5"/>`,
  cash: `<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v.01M18 14.5v.01"/>`,
  truck: `<path d="M2.5 6.5h11v10h-11z"/><path d="M13.5 10h4l3 3v3.5h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>`,
  pin: `<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>`,
  chat: `<path d="M4 5h16v11H10l-5 4v-4H4z"/>`,
  arrow: `<path d="M5 12h14M13 6l6 6-6 6"/>`,
};

/** A stroke icon as a data address, so Satori draws it as a picture. */
function icon(name: IconName, color: string, size: number): ReactNode {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name]}</svg>`;
  return h("img", { src: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`, width: size, height: size, style: { width: size, height: size } });
}

/** A file from public/brand as a data address. Null if the file is missing (the plain name is drawn instead). */
function brandFile(file: string): string | null {
  try {
    const svg = readFileSync(join(process.cwd(), "public", "brand", file));
    return `data:image/svg+xml;base64,${svg.toString("base64")}`;
  } catch {
    return null;
  }
}
const LOGO_RATIO = 264 / 38;

/* ------------------------------------------------------------------ input */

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
  /** The product description (HTML or plain text). Short lines from it become the feature pills. Empty or missing: no pills, the photo gets the whole width. */
  descriptionHtml?: string | null;
  /** Shown as a small tag above the name. */
  categoryName?: string | null;
}

export interface PreparedPhoto {
  dataUri: string;
  width: number;
  height: number;
}

/* ------------------------------------------------------------------ fonts */

type FontSpec = { name: string; data: Buffer; weight: 600 | 800; style: "normal" };
let fontCache: FontSpec[] | null = null;
let family = "Inter, Noto Sans Bengali";

/**
 * The fonts ship with the @fontsource packages (static .woff, which Satori reads). Loaded once.
 * Inter and Noto Sans Bengali are required. Poppins and Hind Siliguri are optional: used first when their files exist.
 */
function loadFonts(): FontSpec[] {
  if (fontCache) return fontCache;
  const root = process.env.FONT_ROOT || join(process.cwd(), "node_modules", "@fontsource");
  const read = (pkg: string, file: string) => readFileSync(join(root, pkg, "files", file));
  const maybe = (name: string, pkg: string, file: string, weight: 600 | 800): FontSpec | null => {
    try {
      return { name, data: read(pkg, file), weight, style: "normal" };
    } catch {
      return null;
    }
  };
  const required: FontSpec[] = [
    { name: "Inter", data: read("inter", "inter-latin-600-normal.woff"), weight: 600, style: "normal" },
    { name: "Inter", data: read("inter", "inter-latin-800-normal.woff"), weight: 800, style: "normal" },
    { name: "Noto Sans Bengali", data: read("noto-sans-bengali", "noto-sans-bengali-bengali-600-normal.woff"), weight: 600, style: "normal" },
    { name: "Noto Sans Bengali", data: read("noto-sans-bengali", "noto-sans-bengali-bengali-800-normal.woff"), weight: 800, style: "normal" },
  ];
  const poppins = [maybe("Poppins", "poppins", "poppins-latin-600-normal.woff", 600), maybe("Poppins", "poppins", "poppins-latin-800-normal.woff", 800)].filter((f): f is FontSpec => f !== null);
  // Hind Siliguri has no 800: its 700 stands in for the heavy weight.
  const hind = [maybe("Hind Siliguri", "hind-siliguri", "hind-siliguri-bengali-600-normal.woff", 600), maybe("Hind Siliguri", "hind-siliguri", "hind-siliguri-bengali-700-normal.woff", 800)].filter((f): f is FontSpec => f !== null);
  const names = [poppins.length === 2 ? "Poppins" : null, "Inter", hind.length === 2 ? "Hind Siliguri" : null, "Noto Sans Bengali"].filter((n): n is string => n !== null);
  family = names.join(", ");
  fontCache = [...(poppins.length === 2 ? poppins : []), ...required.slice(0, 2), ...(hind.length === 2 ? hind : []), ...required.slice(2)];
  return fontCache;
}

const el = (type: string, style: CSSProperties, ...children: ReactNode[]): ReactNode => h(type, { style: { display: "flex", boxSizing: "border-box", fontFamily: family, ...style } }, ...children);

/* ------------------------------------------------------------------ text helpers */

const BENGALI = /[\u0980-\u09FF]/;

/** How many characters fit in the same space: Bengali text has many combining marks, which take no width, so it fits more code units. */
export function allowance(text: string, max: number, bengaliFactor = 1.5): number {
  return BENGALI.test(text) ? Math.round(max * bengaliFactor) : max;
}

/** Shorten a long product name at a word boundary. */
export function shortName(name: string, max = 64): string {
  const clean = name.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&amp;": "&" };

/** Lines about delivery, contact, codes and prices are not product features (the picture already shows the price and the delivery facts). */
const NOISE = /(product\s*code|item\s*code|\bsku\b|\bcode\b|whatsapp|hotline|\bcall\b|contact|inbox|messenger|facebook|https?:|www\.|delivery|shipping|courier|payment|order\s*now|\bprice\b|\bbdt\b|\btk\b|৳|মূল্য|দাম|কোড|যোগাযোগ|হটলাইন|ডেলিভারি|কুরিয়ার|অর্ডার|ইনবক্স|মেসেজ|টাকা|পেমেন্ট)/i;

/**
 * Up to `max` short feature lines from a product description: list items, lines and sentences that are short enough to read at a glance.
 * Lines that fit within `maxChars` come first; longer ones are cut at a word. Noise (codes, prices, delivery, contact) is dropped.
 */
export function extractFeatures(html: string | null | undefined, max = 4, maxChars = 30): string[] {
  if (!html || max <= 0) return [];
  const text = html
    .replace(/<\/(p|li|div|h[1-6]|tr|ul|ol|table)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(nbsp|lt|gt|quot|#39|amp);/g, (m) => ENTITIES[m] ?? m);
  const pieces = text.split(/[\n\r•●▪■◆✔✅☑➤►▶✓]+/u).flatMap((line) => line.split(/(?<=[.!?।])\s+/u));
  const seen = new Set<string>();
  const fits: string[] = [];
  const longer: string[] = [];
  for (const piece of pieces) {
    const clean = piece
      .replace(/\s+/g, " ")
      .replace(/^[\s\-–—*·:;,.>]+/, "")
      .replace(/^\d{1,2}[.)]\s+/, "")
      .replace(/[\s.,;:।!?\-–—]+$/, "")
      .trim();
    if (clean.length < 5 || clean.length > 110) continue;
    if (!/\p{L}/u.test(clean)) continue;
    if (NOISE.test(clean)) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    (clean.length <= allowance(clean, maxChars, 1.4) ? fits : longer).push(clean);
  }
  return [...fits, ...longer].slice(0, max).map((f) => shortName(f, allowance(f, maxChars, 1.4)));
}

/* ------------------------------------------------------------------ photo */

/** The photo as a JPEG that fits the card: edges cropped if asked, flattened on white, at most 1100 px. */
async function preparePhoto(photo: Buffer, cropEdgesPercent: number): Promise<PreparedPhoto> {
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

/* ------------------------------------------------------------------ layout */

interface Layout {
  pad: number;
  gap: number;
  header: number;
  /** Font size of the site address chip. */
  host: number;
  cat: number;
  name: number;
  /** Longest product name drawn (two lines at this size). */
  nameMax: number;
  pill: number;
  price: number;
  strike: number;
  cta: number;
  trust: number;
  trustIcon: number;
  trustText: number;
  feat: number;
  featH: number;
  featGap: number;
  featIcon: number;
  featMax: number;
  featChars: number;
  badge: number;
  radius: number;
}

/** Measurements for each shape. The photo area gets whatever height is left. 1:1 and 4:5 put the pills beside the photo; 9:16 puts them under it. */
const LAYOUT: Record<CreativeSize, Layout> = {
  "1:1": { pad: 40, gap: 16, header: 64, host: 20, cat: 20, name: 46, nameMax: 60, pill: 92, price: 54, strike: 30, cta: 30, trust: 98, trustIcon: 48, trustText: 21, feat: 24, featH: 92, featGap: 14, featIcon: 48, featMax: 4, featChars: 26, badge: 148, radius: 40 },
  "4:5": { pad: 48, gap: 20, header: 72, host: 22, cat: 22, name: 54, nameMax: 50, pill: 104, price: 62, strike: 34, cta: 34, trust: 112, trustIcon: 56, trustText: 23, feat: 27, featH: 104, featGap: 16, featIcon: 56, featMax: 4, featChars: 32, badge: 170, radius: 44 },
  "9:16": { pad: 56, gap: 26, header: 88, host: 21, cat: 26, name: 68, nameMax: 42, pill: 124, price: 74, strike: 40, cta: 40, trust: 140, trustIcon: 60, trustText: 25, feat: 32, featH: 124, featGap: 18, featIcon: 66, featMax: 4, featChars: 34, badge: 210, radius: 52 },
};

const ring = (cx: number, cy: number, d: number, style: CSSProperties): ReactNode => el("div", { position: "absolute", left: Math.round(cx - d / 2), top: Math.round(cy - d / 2), width: Math.round(d), height: Math.round(d), borderRadius: 9999, ...style });

/** The whole picture as a Satori element tree. Pure: no files, no fonts, so it can be tested and previewed on its own. */
export function buildCreative(input: CreativeInput, photo: PreparedPhoto, logo: string | null): ReactNode {
  const { width, height } = SIZE_PX[input.size];
  const L = LAYOUT[input.size];
  const stack = input.size === "9:16";
  const innerW = width - L.pad * 2;
  const features = extractFeatures(input.descriptionHtml, L.featMax, L.featChars);
  const category = (input.categoryName ?? "").replace(/\s+/g, " ").trim();

  // Heights of the blocks, top to bottom. Whatever is left is the photo area.
  const chipBlock = Math.round(L.cat * 1.3 + 14);
  const titleH = chipBlock + 10 + Math.round(2 * L.name * 1.2) + 12 + 8;
  const heroH = height - L.pad * 2 - L.header - titleH - L.pill - L.trust - L.gap * 5;

  // The photo card and the pills.
  const featRows = stack ? Math.ceil(features.length / 2) : 0;
  const featBlockH = featRows > 0 ? featRows * L.featH + (featRows - 1) * L.featGap : 0;
  const featW = Math.round(innerW * 0.38);
  const cardW = features.length > 0 && !stack ? innerW - featW - L.gap : innerW;
  const cardH = stack && features.length > 0 ? heroH - featBlockH - L.gap : heroH;

  // The photo is shown whole, never cropped by the card ("contain"), centred on white.
  const boxPad = 28;
  const scale = Math.min((cardW - boxPad * 2) / photo.width, (cardH - boxPad * 2) / photo.height);
  const imgW = Math.round(photo.width * scale);
  const imgH = Math.round(photo.height * scale);

  // Where the photo card sits on the picture, for the rings behind it.
  const heroTop = L.pad + L.header + L.gap + titleH + L.gap;
  const cardCx = L.pad + (features.length > 0 && !stack ? innerW - cardW / 2 : innerW / 2);
  const cardCy = heroTop + cardH / 2;
  const base = Math.min(cardW, cardH);

  const decor = [
    el("div", { position: "absolute", left: width - 380, top: -260, width: 640, height: 640, borderRadius: 9999, background: "rgba(245,179,1,0.16)" }),
    el("div", { position: "absolute", left: -260, top: Math.round(height * 0.52), width: 560, height: 560, borderRadius: 9999, background: "rgba(0,29,107,0.05)" }),
    ring(cardCx, cardCy, base * 1.02, { background: "rgba(245,179,1,0.22)" }),
    ring(cardCx, cardCy, base * 1.3, { border: "3px solid rgba(0,29,107,0.10)" }),
    ring(cardCx, cardCy, base * 1.62, { border: "3px solid rgba(0,29,107,0.06)" }),
  ];

  const header = el(
    "div",
    { width: innerW, height: L.header, alignItems: "center", justifyContent: "space-between" },
    logo
      ? h("img", { src: logo, width: Math.round(L.header * 0.62 * LOGO_RATIO), height: Math.round(L.header * 0.62), alt: BRAND })
      : el("div", { fontSize: L.header * 0.6, fontWeight: 800, color: NAVY, letterSpacing: -0.5 }, BRAND),
    input.siteHost ? el("div", { fontSize: L.host, fontWeight: 600, color: NAVY, background: "rgba(0,29,107,0.07)", padding: "10px 22px", borderRadius: 999, whiteSpace: "nowrap" }, shortName(input.siteHost, 44)) : null,
  );

  const title = el(
    "div",
    { width: innerW, height: titleH, flexDirection: "column", justifyContent: "center" },
    category
      ? el("div", { alignSelf: "flex-start", background: "rgba(245,179,1,0.26)", color: NAVY, fontSize: L.cat, fontWeight: 800, letterSpacing: 2.5, textTransform: "uppercase", padding: "5px 18px", borderRadius: 999, marginBottom: 10 }, shortName(category, 28))
      : el("div", { height: chipBlock }),
    el("div", { fontSize: L.name, fontWeight: 800, color: NAVY_DARK, lineHeight: 1.2, letterSpacing: -0.5 }, shortName(input.name, allowance(input.name, L.nameMax, 1.7))),
    el("div", { width: 120, height: 8, borderRadius: 4, background: ACCENT, marginTop: 12 }),
  );

  const pill = (text: string, w?: number): ReactNode =>
    el(
      "div",
      { width: w, height: L.featH, background: WHITE, borderRadius: 999, alignItems: "center", gap: 14, paddingLeft: Math.round((L.featH - L.featIcon) / 2), paddingRight: Math.round(L.featH * 0.42), border: `2px solid ${LINE}`, boxShadow: "0 8px 22px rgba(0,29,107,0.10)" },
      el("div", { width: L.featIcon, height: L.featIcon, borderRadius: 9999, background: NAVY, alignItems: "center", justifyContent: "center", flexShrink: 0 }, icon("check", WHITE, Math.round(L.featIcon * 0.56))),
      el("div", { flex: 1, fontSize: L.feat, fontWeight: 600, color: INK, lineHeight: 1.25, maxHeight: L.featH - 14, overflow: "hidden" }, text),
    );

  const badge =
    input.discountPercent && input.discountPercent > 0
      ? el(
          "div",
          { position: "absolute", top: 8, right: 8, width: L.badge, height: L.badge, borderRadius: 9999, background: ACCENT, border: `6px solid ${WHITE}`, color: NAVY_DARK, flexDirection: "column", alignItems: "center", justifyContent: "center", transform: "rotate(12deg)", boxShadow: "0 12px 28px rgba(0,15,58,0.28)" },
          el("div", { fontSize: Math.round(L.badge * 0.34), fontWeight: 800, lineHeight: 1 }, `${input.discountPercent}%`),
          el("div", { fontSize: Math.round(L.badge * 0.2), fontWeight: 800, lineHeight: 1, letterSpacing: 2, marginTop: 4 }, "OFF"),
        )
      : null;

  const card = el(
    "div",
    { width: cardW, height: cardH, background: WHITE, borderRadius: L.radius, alignItems: "center", justifyContent: "center", overflow: "hidden", boxShadow: "0 20px 44px rgba(0,29,107,0.20)" },
    h("img", { src: photo.dataUri, width: imgW, height: imgH, style: { width: imgW, height: imgH } }),
  );

  const hero = stack
    ? el(
        "div",
        { position: "relative", width: innerW, height: heroH, flexDirection: "column", gap: L.gap },
        card,
        features.length > 0 ? el("div", { width: innerW, flexWrap: "wrap", gap: L.featGap }, ...features.map((f) => pill(f, Math.round((innerW - L.featGap) / 2)))) : null,
        badge,
      )
    : el(
        "div",
        { position: "relative", width: innerW, height: heroH, gap: L.gap },
        features.length > 0 ? el("div", { width: featW, height: heroH, flexDirection: "column", justifyContent: "center", gap: L.featGap }, ...features.map((f) => pill(f, featW))) : null,
        card,
        badge,
      );

  // Price pill: old price struck through on white, then the price big on navy. Long prices get a smaller size and no "only" label.
  const priceText = formatPrice(input.price);
  const long = priceText.length >= 7;
  const priceFont = Math.round(long ? L.price * 0.88 : L.price);
  const pricePill = el(
    "div",
    { height: L.pill, borderRadius: 999, overflow: "hidden", border: `3px solid ${NAVY}`, flexShrink: 0, boxShadow: "0 12px 28px rgba(0,29,107,0.22)" },
    input.compareAtPrice && input.discountPercent ? el("div", { background: WHITE, alignItems: "center", padding: `0 ${Math.round(L.pill * 0.28)}px`, fontSize: L.strike, fontWeight: 600, color: MUTED, textDecoration: "line-through", whiteSpace: "nowrap" }, formatPrice(input.compareAtPrice)) : null,
    el(
      "div",
      { background: NAVY, alignItems: "center", gap: 12, padding: `0 ${Math.round(L.pill * 0.32)}px`, color: WHITE, whiteSpace: "nowrap" },
      long ? null : el("div", { fontSize: Math.round(L.cta * 0.78), fontWeight: 800, color: ACCENT }, PRICE_LABEL),
      el("div", { fontSize: priceFont, fontWeight: 800, lineHeight: 1 }, priceText),
    ),
  );

  const cta = el(
    "div",
    { flexGrow: 1, height: L.pill, borderRadius: 999, background: `linear-gradient(90deg, #FFCB2E 0%, ${ACCENT} 100%)`, color: NAVY_DARK, alignItems: "center", justifyContent: "center", gap: 14, whiteSpace: "nowrap", boxShadow: "0 12px 28px rgba(245,179,1,0.45)" },
    el("div", { fontSize: L.cta, fontWeight: 800 }, CTA_TEXT),
    icon("arrow", NAVY_DARK, Math.round(L.cta * 1.05)),
  );

  const buyRow = el("div", { width: innerW, height: L.pill, alignItems: "center", gap: L.gap }, pricePill, cta);

  const trustItems: ReactNode[] = [];
  TRUST.forEach((t, i) => {
    if (i > 0) trustItems.push(el("div", { width: 2, height: Math.round(L.trust * 0.5), background: LINE, flexShrink: 0 }));
    trustItems.push(
      el(
        "div",
        { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
        el("div", { width: L.trustIcon, height: L.trustIcon, borderRadius: 9999, background: NAVY, alignItems: "center", justifyContent: "center", flexShrink: 0 }, icon(t.icon, WHITE, Math.round(L.trustIcon * 0.54))),
        el("div", { flexDirection: "column", lineHeight: 1.25 }, el("div", { fontSize: L.trustText, fontWeight: 800, color: NAVY_DARK, whiteSpace: "nowrap" }, t.top), el("div", { fontSize: L.trustText, fontWeight: 600, color: MUTED, whiteSpace: "nowrap" }, t.bottom)),
      ),
    );
  });
  const trust = el("div", { width: innerW, height: L.trust, background: WHITE, borderRadius: Math.round(L.trust * 0.36), alignItems: "center", padding: "0 20px", border: `2px solid ${LINE}`, boxShadow: "0 10px 26px rgba(0,29,107,0.10)" }, ...trustItems);

  return el(
    "div",
    { position: "relative", width, height, flexDirection: "column", gap: L.gap, padding: L.pad, overflow: "hidden", background: "linear-gradient(165deg, #E4ECFF 0%, #FFFFFF 48%, #FFF3D1 100%)" },
    ...decor,
    header,
    title,
    hero,
    buyRow,
    trust,
  );
}

/** Draw the picture. Returns a JPEG. Throws if the photo cannot be read. */
export async function renderCreative(input: CreativeInput): Promise<Buffer> {
  const { width, height } = SIZE_PX[input.size];
  const fonts = loadFonts();
  const photo = await preparePhoto(input.photo, input.cropEdgesPercent ?? 0);
  const svg = await satori(buildCreative(input, photo, brandFile("logo.svg")), { width, height, fonts });
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}
