import type { TrackedOrder } from "./order-view";

/** What /api/account returns and the account page shows. */
export interface AccountProfile {
  name: string;
  phone: string;
  email: string;
  district: string;
  area: string;
  address: string;
}

export interface AccountData {
  profile: AccountProfile;
  orders: TrackedOrder[];
}
