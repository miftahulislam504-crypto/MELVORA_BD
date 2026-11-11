/** The order just placed in this browser tab. Kept in sessionStorage so the confirmation page can show it. */
export const LAST_ORDER_KEY = "msb-last-order";

export interface LastOrder {
  orderNo: string;
  total: number;
  phone: string;
  district: string;
  itemCount: number;
}
