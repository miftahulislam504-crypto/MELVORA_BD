import sanitizeHtml from "sanitize-html";

const allowed = {
  allowedTags: ["p", "br", "ul", "ol", "li", "strong", "b", "em", "i", "h3", "h4", "table", "thead", "tbody", "tr", "th", "td"],
  allowedAttributes: {},
  disallowedTagsMode: "discard" as const,
};

/** Keep simple formatting only: no scripts, styles, links, images or attributes. */
export function cleanDescription(html: string | null | undefined): string | null {
  if (!html) return null;
  const cleaned = sanitizeHtml(html, allowed).trim();
  return cleaned.length > 0 ? cleaned : null;
}

/** Plain text version, used later for social captions. */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
