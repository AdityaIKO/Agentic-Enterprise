import { load } from "@/lib/store";
import { AddSupplier, SupplierCard } from "@/components/Suppliers";
import { Empty, Head } from "@/components/ui";
import { exampleSupplier } from "@/lib/demo";
import { gradesOf } from "@/lib/suppliers";

export const metadata = { title: "Suppliers" };
export const dynamic = "force-dynamic";

export default function Suppliers() {
  const s = load(), used = (id: string) => s.orders.filter((o) => o.supplierId === id && !["shipped", "closed"].includes(o.status)).reduce((a, o) => a + o.qtyT, 0), grades = s.products.map((p) => ({ id: p.id, name: p.name })), some = s.suppliers.some(exampleSupplier);
  return (
    <div>
      <Head title="Suppliers" how={<p>These numbers choose the supplier for an order, check the time against the buyer&apos;s deadline, and check how much a supplier can still make this month. Enter the real payment terms: without them you are reminded before every purchase order. To stop using a supplier, untick &ldquo;In use&rdquo;; the history stays.</p>}>Who makes your charcoal, how much, and how fast.</Head>
      {some && <p className="card warn" style={{ background: "var(--warn-bg)", borderColor: "transparent" }}><b>Some suppliers are still examples.</b> Press Edit and put in the real name and numbers. Until then the days and tons on orders are guesses.</p>}
      {s.suppliers.length ? [...s.suppliers].sort((a, b) => Number(b.active) - Number(a.active)).map((p) => <SupplierCard key={p.id} p={p} parts={gradesOf(s, p.id)} grades={grades} usedT={used(p.id)} example={exampleSupplier(p)} />) : <Empty title="No suppliers yet">Add the first one below.</Empty>}
      <AddSupplier grades={grades} />
    </div>
  );
}
