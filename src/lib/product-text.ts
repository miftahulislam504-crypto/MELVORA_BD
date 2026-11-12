/** Plain text from the product-content job (paragraphs, and lines starting with "- " as a list) to blocks the page can draw without any HTML. */
export type TextBlock = { type: "p"; text: string } | { type: "ul"; items: string[] };

export function parseBlocks(text: string | null | undefined): TextBlock[] {
  const blocks: TextBlock[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  const flushParagraph = () => {
    if (paragraph.length > 0) blocks.push({ type: "p", text: paragraph.join(" ") });
    paragraph = [];
  };
  const flushList = () => {
    if (list.length > 0) blocks.push({ type: "ul", items: list });
    list = [];
  };
  for (const raw of (text ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    const item = /^[-•*]\s+(.+)$/.exec(line);
    if (item) {
      flushParagraph();
      list.push(item[1].trim());
    } else {
      flushList();
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushList();
  return blocks;
}
