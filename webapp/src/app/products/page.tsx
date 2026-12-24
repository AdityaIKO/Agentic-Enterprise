import { load } from "@/lib/store";
import { marginTable } from "@/lib/agents/quote";
import { ProductEditor } from "@/components/Actions";
import { Table } from "@/components/Table";
import { Bar, Head } from "@/components/ui";
import { pipeline } from "@/lib/sales/money";

export const metadata = { title: "Prices" };
export const dynamic = "force-dynamic";

export default function Products() {
  const s = load(), rows = marginTable(s.products), top = Math.max(1, ...rows.map((r) => r.marginPerContainer)), example = pipeline(s).example;
  return (
    <div>
      <Head title="Prices" how={<p>Your income is the list price minus what you pay the supplier. Prices are in dollars per ton, FOB, without freight. Hardwood suppliers quote in rupiah, turned into dollars at {s.settings.idrPerUsd.toLocaleString("en-US")} (change it in Settings). A full 40 ft container is counted as 27 tons.</p>}>What you pay, what the buyer pays, and what stays with you. Change a number and the margin moves with it.</Head>
      {example && <p className="card warn" style={{ background: "var(--warn-bg)", borderColor: "transparent" }}><b>These are still example prices.</b> Quotes and margins become real when you enter yours.</p>}
      <Table find="products"><table>
        <thead><tr><th>Product</th><th>You pay</th><th>Buyer pays</th><th>Markup</th><th className="num">On a 40 ft</th><th></th><th>Compared</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.product.id}><td><b>{r.product.name}</b><div className="mute">{r.product.spec}</div><div className="mute small">{r.product.packing}{r.product.supplierNote ? `; ${r.product.supplierNote}` : ""}</div></td><ProductEditor p={r.product} /><td data-v={r.marginPerContainer}><Bar part={r.marginPerContainer / top} tone="ok" label={`${Math.round((100 * r.marginPerContainer) / top)}% of the best margin`} /></td></tr>)}</tbody>
      </table></Table>
    </div>
  );
}
