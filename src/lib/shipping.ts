import rawConfig from "../../config/shipping.json";

export interface ShippingConfig {
  insideDhakaFee: number;
  outsideDhakaFee: number;
  insideDhakaDistricts: string[];
}

/** Used for any value that is missing or invalid in config/shipping.json. */
export const DEFAULT_SHIPPING: ShippingConfig = { insideDhakaFee: 60, outsideDhakaFee: 120, insideDhakaDistricts: ["Dhaka"] };

const validFee = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 5000 ? value : fallback;

export function readShippingConfig(value: unknown): ShippingConfig {
  const v = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  const districts = Array.isArray(v.insideDhakaDistricts) ? v.insideDhakaDistricts.filter((d): d is string => typeof d === "string" && d.trim() !== "") : null;
  return {
    insideDhakaFee: validFee(v.insideDhakaFee, DEFAULT_SHIPPING.insideDhakaFee),
    outsideDhakaFee: validFee(v.outsideDhakaFee, DEFAULT_SHIPPING.outsideDhakaFee),
    insideDhakaDistricts: districts && districts.length > 0 ? districts : DEFAULT_SHIPPING.insideDhakaDistricts,
  };
}

export const shippingConfig: ShippingConfig = readShippingConfig(rawConfig);

export interface ShippingQuote {
  fee: number;
  zone: "inside-dhaka" | "outside-dhaka";
}

/** Delivery fee for a district. The same function runs in the browser (preview) and on the server (the real charge). */
export function computeShipping(district: string, config: ShippingConfig = shippingConfig): ShippingQuote {
  const inside = config.insideDhakaDistricts.some((d) => d.trim().toLowerCase() === district.trim().toLowerCase());
  return inside ? { fee: config.insideDhakaFee, zone: "inside-dhaka" } : { fee: config.outsideDhakaFee, zone: "outside-dhaka" };
}
