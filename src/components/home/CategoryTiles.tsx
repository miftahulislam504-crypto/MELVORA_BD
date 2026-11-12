import Image from "next/image";
import Link from "next/link";
import type { SVGProps } from "react";
import type { Category } from "@/lib/catalog";
import { productCountLabel } from "@/lib/home-content";
import { BearIcon, DressIcon, GridIcon, HomeIcon, LaptopIcon, ShirtIcon, SnowflakeIcon } from "../icons";
import HomeHeading from "./HomeHeading";
import ScrollRow from "./ScrollRow";

type IconComponent = (p: SVGProps<SVGSVGElement>) => React.JSX.Element;

/** A picture for the category when the database has none: matched on its name, so renaming a category in config/categories.json keeps working. */
export function categoryIcon(category: Pick<Category, "name" | "slug">): IconComponent {
  const text = `${category.name} ${category.slug}`.toLowerCase();
  if (/women|woman|ladies|lady|girl/.test(text)) return DressIcon;
  if (/\bmen|\bman\b|boys|gents/.test(text)) return ShirtIcon;
  if (/gadget|electronic|mobile|phone|computer|laptop/.test(text)) return LaptopIcon;
  if (/kid|baby|toy|child/.test(text)) return BearIcon;
  if (/winter|cold|sweater|jacket/.test(text)) return SnowflakeIcon;
  if (/home|lifestyle|house|kitchen|furniture/.test(text)) return HomeIcon;
  return GridIcon;
}

export function CategoryIcon({ category, size = 36 }: { category: Category; size?: number }) {
  if (category.image_url) {
    return <Image src={category.image_url} alt="" width={size} height={size} unoptimized className="rounded-full object-cover" style={{ width: size, height: size }} />;
  }
  const Icon = categoryIcon(category);
  return <Icon width={size} height={size} strokeWidth={1.6} />;
}

/** "Shop by Category": one row of tiles. A card with arrow buttons on a desktop, a plain sideways-scrolling row on a phone. */
export default function CategoryTiles({ categories }: { categories: Category[] }) {
  if (categories.length === 0) return null;
  return (
    <section id="categories" aria-labelledby="cat-heading" className="scroll-mt-24 md:rounded-card md:border md:border-line md:bg-white md:p-5 md:shadow-sm">
      <HomeHeading id="cat-heading" title="Shop by Category" subtitle="Find your favourite category" href="/categories" linkLabel="View All" desktopLinkLabel="View all categories" pill />
      <ScrollRow
        label="categories"
        listClass="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:-mx-6 sm:px-6 md:mx-0 md:gap-3 md:px-0"
      >
        {categories.map((category) => (
          <li key={category.id} className="shrink-0 snap-start md:w-[calc((100%-3.75rem)/6)]">
            <Link
              href={`/category/${category.slug}`}
              aria-label={category.name}
              title={category.name}
              className="flex h-[4.5rem] w-[4.5rem] items-center justify-center rounded-card border border-brand-100/70 bg-gradient-to-b from-brand-50 to-brand-50/60 text-brand-700 transition-colors hover:border-brand-700 sm:h-20 sm:w-20 md:h-full md:w-full md:flex-col md:gap-2 md:px-3 md:py-5"
            >
              <CategoryIcon category={category} size={36} />
              <span className="hidden text-sm font-semibold leading-tight text-ink md:block md:text-center">{category.name}</span>
              {category.productCount !== null && <span className="hidden text-xs leading-none text-muted md:block">{productCountLabel(category.productCount)}</span>}
            </Link>
          </li>
        ))}
      </ScrollRow>
    </section>
  );
}
