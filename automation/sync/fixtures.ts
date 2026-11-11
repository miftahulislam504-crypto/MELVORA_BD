import type { RawProduct } from "./supplier";

/** Shaped like the sample response in the supplier docs (product id 14). */
export const hoodie: RawProduct = {
  id: 14,
  name: "Men's winter hoodie",
  category_id: 1,
  details: "<ul><li>Men's winter hoodie</li><li>fabric: Cotton+fleece (inside brush)</li><li>Fabric &amp; Print Color Guarantee</li></ul>",
  discount: 80,
  price: 500,
  product_attribute: { id: 1, product_id: 14, attribute_id: 1 },
  product_code: 3002,
  product_image: [{ id: 11, product_id: 14, product_image: "images/products/OSbQMeBGe91Qe70rw14pmYENwtgTKYeaK9hcGSRe.jpg" }],
  product_variant: [
    { id: 1, product_id: 14, variant_id: 2 },
    { id: 2, product_id: 14, variant_id: 3 },
  ],
  reselling_price: 750,
  sale_price: 420,
  slug: "mens-winter-hoodie-3002",
  status: 3,
  thumbnail_img: "1669471845hoodie 2.jpg",
};
