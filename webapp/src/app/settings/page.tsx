import { load } from "@/lib/store";
import { ResetBox, SettingsForm } from "@/components/Actions";
import { Table } from "@/components/Table";
import { Head, Sec } from "@/components/ui";
import { RoutinesForm } from "@/components/OfficeControls";
import { ROUTINES, routineConfig } from "@/lib/routines";
import { OpsBotCard } from "@/components/OpsBot";
import { OpenersCard } from "@/components/Openers";
import { GreetingCard } from "@/components/Greeting";
import { routingTable } from "@/lib/ai/gateway";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default function Settings() {
  const s = load();
  const route = routingTable();
  const num: Record<string, number> = {};
  for (const [k, v] of Object.entries(s.settings)) if (typeof v === "number") num[k] = v;
  const real = `${s.inquiries.length} inquiries, ${s.orders.length} orders, ${s.leads.length} leads, ${Object.keys(s.buyers ?? {}).length} buyers and all your prices`;
  return (
    <div>
      <Head title="Settings">Your limits, the daily routines, the bots and the model.</Head>
      <nav className="chips" aria-label="On this page" style={{ marginBottom: 22 }}>{[["limits", "Price limits"], ["routines", "Daily routines"], ["model", "Model"], ["whatsapp", "WhatsApp"], ["openers", "Ad messages"], ["bots", "Telegram"], ["reset", "Start over"]].map(([id, n]) => <a key={id} className="chip" href={`#${id}`}>{n}</a>)}</nav>
      <Sec title="Price limits" id="limits" /><SettingsForm s={num} />
      <Sec title="Daily routines" id="routines" /><p className="mute">Small jobs that run once a day by themselves. Each one reads, raises a notice or prepares a decision. None can send, pay or approve anything.</p>
      <RoutinesForm routines={ROUTINES} config={routineConfig(s)} lastRun={s.routineRuns ?? {}} />
      <Sec title="Model" id="model" />
      <div className="card">{route.some((r) => r.model) ? <p className="ok" style={{ fontWeight: 600 }}>A model is connected.</p> : <p><b>No model is connected.</b> The agents work with rules and templates. To use your own plan, put <code>AI_PROVIDER=plan</code> in <code>webapp/.env</code>, restart, and check with <code>npm run doctor</code>. No key and no extra bill; daily limits keep room for your own work.</p>}
        <Table sort={false}><table><thead><tr><th>Job</th><th>Does</th><th>Model</th></tr></thead><tbody>{route.map((r) => <tr key={r.role}><td>{r.role}</td><td className="mute">{r.job}</td><td>{r.model ?? <span className="mute">rules only</span>}{r.model && <div className="mute">{r.provider}{r.own ? "" : ", the shared one"}</div>}</td></tr>)}</tbody></table></Table>
        <details className="more"><summary>Use another model or provider</summary><p className="mute">Set <code>AI_BASE_URL</code>, <code>AI_MODEL</code> and, if needed, <code>AI_API_KEY</code> for any OpenAI-compatible service, also a free local one. One job can have its own with <code>AI_MODEL_READER</code>, <code>_WRITER</code>, <code>_REVIEWER</code> or <code>_THINKER</code>, and <code>AI_BASE_URL_</code> and <code>AI_API_KEY_</code> in the same way. Numbers, prices and claims never come from a model. Calls and cost are on <a href="/assurance">Health and safety</a>.</p></details></div>
      <Sec title="WhatsApp: the first reply" id="whatsapp" /><GreetingCard />
      <Sec title="Messages from ads and the website form" id="openers" /><OpenersCard />
      <Sec title="Telegram" id="bots" /><OpsBotCard />
      <Sec title="Start over" id="reset" /><ResetBox real={real} />
    </div>
  );
}
