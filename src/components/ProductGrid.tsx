import type { ProductSummary } from "@/lib/catalog";
import ProductCard from "./ProductCard";

/** Two columns on phones, up to four on desktop. The first row loads eagerly. */
export default function ProductGrid({ products }: { products: ProductSummary[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
      {products.map((product, index) => (
        <li key={product.id}>
          <ProductCard product={product} priority={index < 4} />
        </li>
      ))}
    </ul>
  );
}
