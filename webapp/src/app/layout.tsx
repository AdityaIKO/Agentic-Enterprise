import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Kraka Ops Copilot", description: "Software agents that help a charcoal trader run quoting, purchasing, documents, shipping, cash and marketing." };

const nav: [string, [string, string][]][] = [
  ["Overview", [["/", "Today"], ["/office", "Office"], ["/assurance", "Assurance"], ["/activity", "Agent activity"], ["/feedback", "Agent goals and feedback"], ["/eval", "Evaluation"], ["/audit", "Audit log"]]],
  ["Sell", [["/registry", "Lead registry"], ["/leads", "Lead finder"], ["/inquiries", "Inquiries (RFQ agent)"], ["/customers", "Customers"], ["/followups", "Follow-ups"], ["/orders", "Orders"], ["/marketing", "Marketing agent"], ["/content", "Content studio"]]],
  ["Supply", [["/products", "Products and prices"], ["/suppliers", "Suppliers"], ["/freight", "Freight rates"]]],
  ["Money", [["/finance", "Finance agent"]]],
  ["Setup", [["/settings", "Settings"]]],
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <nav className="side">
            <h1>Kraka Ops Copilot</h1>
            <small>Charcoal trading</small>
            {nav.map(([g, links]) => (
              <div key={g}>
                <div className="grp">{g}</div>
                {links.map(([h, t]) => <Link key={h} href={h}>{t}</Link>)}
              </div>
            ))}
          </nav>
          <main>{children}</main>
        </div>
      </body>
    </html>
  );
}
