import type { CategoryShelf } from "@/lib/catalog";
import ProductCard from "../ProductCard";
import HomeHeading from "./HomeHeading";

/**
 * One block per category, above "All Products": the category name as the title, four products, and a "View all products" link
 * to that category's page.
 */
export default function CategoryShelves({ shelves }: { shelves: CategoryShelf[] }) {
  return (
    <>
      {shelves.map(({ category, products }) => (
        <section key={category.id} aria-labelledby={`cat-shelf-${category.slug}`}>
          <HomeHeading id={`cat-shelf-${category.slug}`} title={category.name} href={`/category/${category.slug}`} linkLabel="View All" desktopLinkLabel="View all products" />
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
            {products.map((product) => (
              <li key={product.id}>
                <ProductCard product={product} sizes="(min-width: 768px) 25vw, 50vw" />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
