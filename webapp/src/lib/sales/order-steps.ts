/** How far an order is, pure: six steps every order goes through. */
import type { Order, Store } from "../types";

export const STEPS = ["Agreed", "Purchase order", "Production", "Ready", "At sea", "Arrived", "Paid"];
/** The step the order is at now (0 to 6). */
export function stepOf(s: Pick<Store, "shipments" | "invoices">, o: Order): number {
  const sh = s.shipments.find((x) => x.orderId === o.id), inv = s.invoices.filter((i) => i.orderId === o.id), paid = inv.length > 0 && inv.every((i) => i.paid) && inv.some((i) => /bal/i.test(i.kind));
  if (o.status === "closed") return STEPS.length;
  if (sh?.status === "arrived") return paid ? 6 : 5;
  if (sh?.status === "sailed" || o.status === "shipped") return 4;
  if (o.status === "ready" || sh?.status === "gated-in") return 3;
  if (o.status === "production" || o.poStatus === "confirmed") return 2;
  return o.poStatus === "sent" ? 1 : 0;
}
