import type { Candidate } from "./types";

/** A product for tests. */
export function candidate(overrides: Partial<Candidate> = {}): Candidate {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Men's Cotton Polo Shirt",
    slug: "mens-cotton-polo-shirt",
    productCode: "MS-4821",
    categoryId: 1,
    categorySlug: "mens-fashion",
    categoryName: "Men's Fashion",
    descriptionHtml: "<p>Soft cotton polo shirt.</p>",
    sellingPrice: 549,
    compareAtPrice: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    imageUrl: "https://example.test/p/1.webp",
    isMirrored: true,
    ...overrides,
  };
}
