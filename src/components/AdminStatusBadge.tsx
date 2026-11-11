import type { OrderStatus } from "@/lib/order-status";
import { ADMIN_STATUS_LABEL } from "@/lib/order-transitions";

const TONE: Record<OrderStatus, string> = {
  pending: "bg-amber-50 text-amber-800",
  confirmed: "bg-brand-50 text-brand-800",
  sent_to_supplier: "bg-sky-50 text-sky-800",
  shipped: "bg-indigo-50 text-indigo-800",
  delivered: "bg-green-50 text-success",
  cancelled: "bg-red-50 text-danger",
  returned: "bg-red-50 text-danger",
};

export default function AdminStatusBadge({ status }: { status: OrderStatus }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[status]}`}>{ADMIN_STATUS_LABEL[status]}</span>;
}
