/**
 * Own wording for each category page: a one-line intro, a meta description and a short "about" text shown under the product list.
 * Supplier text is shared by every reseller, so writing our own gives search engines something unique to index.
 * Keys are category slugs (see config/categories.json). A category without an entry gets the generic text from categoryCopy().
 */
export interface CategoryCopy {
  intro: string;
  description: string;
  about: string;
}

const COPY: Record<string, CategoryCopy> = {
  "womens-fashion": {
    intro: "Everyday and occasion wear for women, with cash on delivery across Bangladesh.",
    description: "Shop women's fashion online at MELVORA BD: everyday wear and occasion styles with cash on delivery and delivery across Bangladesh.",
    about:
      "Our women's fashion range covers everyday outfits and pieces for special days. Browse by price, check the sizes and colours on each product page, and look at the pictures before you order. You pay when the parcel reaches you, so there is nothing to send in advance. We deliver inside Dhaka and to every district of Bangladesh, and the delivery fee is shown before you confirm your order.",
  },
  "mens-fashion": {
    intro: "Shirts, casual wear and more for men, with cash on delivery across Bangladesh.",
    description: "Shop men's fashion online at MELVORA BD: shirts, casual wear and more with cash on delivery and delivery across Bangladesh.",
    about:
      "Find men's clothing for work, weekends and gatherings in one place. Each product page lists the available sizes and colours, so you can pick what fits before you order. Payment is cash on delivery, and the delivery fee for your district is shown at checkout. If something does not match the listing, see our return policy for how to ask for a return.",
  },
  "kids-zone": {
    intro: "Clothes and everyday items for children, with cash on delivery across Bangladesh.",
    description: "Shop kids' clothes and everyday items online at MELVORA BD with cash on delivery and delivery across Bangladesh.",
    about:
      "Kids Zone brings together clothes and everyday items for children. Check the size details on each product page, because children's sizes can differ from one maker to another. You pay cash on delivery, and we deliver across Bangladesh. If you are not sure about a size or a product, contact us before ordering and we will help.",
  },
  "gadgets-electronics": {
    intro: "Useful gadgets and electronics, with cash on delivery across Bangladesh.",
    description: "Shop gadgets and electronics online at MELVORA BD: everyday devices and accessories with cash on delivery across Bangladesh.",
    about:
      "This category lists everyday gadgets and electronic accessories. Read the product description for what is included in the box and any stated specifications before you order. Payment is cash on delivery, so you check your parcel before you pay. Delivery covers all of Bangladesh, and the fee for your district is shown at checkout.",
  },
  "home-lifestyle": {
    intro: "Products for the home and daily life, with cash on delivery across Bangladesh.",
    description: "Shop home and lifestyle products online at MELVORA BD with cash on delivery and delivery across Bangladesh.",
    about:
      "Home & Lifestyle collects products for the kitchen, the living space and daily routines. Compare prices, look through the product pictures and read the description for sizes and materials where they are given. You pay on delivery, and we ship to every district in Bangladesh.",
  },
  winter: {
    intro: "Warm clothing and winter essentials, with cash on delivery across Bangladesh.",
    description: "Shop winter clothing and essentials online at MELVORA BD with cash on delivery and delivery across Bangladesh.",
    about:
      "The Winter category lists warm clothing and cold-season essentials. Check the size and colour options on each product page before you order. Payment is cash on delivery, and delivery is available across Bangladesh, with the fee shown at checkout.",
  },
};

export function categoryCopy(slug: string, name: string): CategoryCopy {
  const own = COPY[slug];
  if (own) return own;
  return {
    intro: `Shop ${name} with cash on delivery across Bangladesh.`,
    description: `Shop ${name} online at MELVORA BD with cash on delivery and delivery across Bangladesh.`,
    about: `Browse our ${name} products, compare prices and read each product page for sizes, colours and details before you order. You pay cash on delivery, and we deliver to every district of Bangladesh.`,
  };
}
