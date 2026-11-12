import { parseBlocks } from "@/lib/product-text";

/** The product's own description (plain text from the content job) drawn as paragraphs and bullet lists. Never inserts HTML. */
export default function ProductText({ text, className = "" }: { text: string; className?: string }) {
  const blocks = parseBlocks(text);
  if (blocks.length === 0) return null;
  return (
    <div className={`rich-text ${className}`}>
      {blocks.map((block, i) =>
        block.type === "p" ? (
          <p key={i}>{block.text}</p>
        ) : (
          <ul key={i}>
            {block.items.map((item, j) => (
              <li key={j}>{item}</li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}
