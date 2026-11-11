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

/** Shaped like the live feed seen in the check workflow (product id 14): category as a name, plural image and variant keys, no reselling_price. */
export const liveCharger: RawProduct = {
  id: 14,
  name: "X01 Full Charge Separator - Type-C Auto Power Cut-Off Charging Protector",
  product_code: 3002,
  category: "Gadgets & Electronics",
  thumbnail_img: "https://mohasagor.com.bd/public/storage/images/products/4BQ47gb7HC1anqjNVtyUAhgBukNWBFcYKXCXDIyj.png",
  slug: "mens-winter-hoodie-3002",
  price: 690,
  sale_price: 490,
  status: "active",
  stock_status: "available",
  stock: 0,
  video_url: null,
  details: "<ul><li>Auto power cut-off</li></ul>",
  product_variants: [
    { id: 33523, product_id: 14, attribute: "Color", variant: "White" },
    { id: 33524, product_id: 14, attribute: "Color", variant: "Blue" },
  ],
  product_images: [
    { id: 11, product_id: 14, product_image: "https://mohasagor.com.bd/public/storage/images/products/4BQ47gb7HC1anqjNVtyUAhgBukNWBFcYKXCXDIyj.png" },
    { id: 29443, product_id: 14, product_image: "https://mohasagor.com.bd/public/storage/images/products/MpLieZnq0evEREUoIqZj70ENzeyFLlkpKJLxtjgN.jpg" },
  ],
};
