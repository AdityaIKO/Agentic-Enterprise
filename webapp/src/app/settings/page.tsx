import { load } from "@/lib/store";
import { SettingsForm } from "@/components/Actions";
import { RoutinesForm } from "@/components/OfficeControls";
import { ROUTINES, routineConfig } from "@/lib/routines";
import { OpsBotCard } from "@/components/OpsBot";
import { OpenersCard } from "@/components/Openers";
import { GreetingCard } from "@/components/Greeting";
import { routingTable } from "@/lib/ai/gateway";

export const dynamic = "force-dynamic";

export default function Settings() {
  const s = load();
  const route = routingTable();
  const num: Record<string, number> = {};
  for (const [k, v] of Object.entries(s.settings)) if (typeof v === "number") num[k] = v;
  return (
    <div>
      <h2>Settings</h2>
      <p className="lead">The negotiation cap and minimum markup used by the pricing and negotiation agents. Markups themselves are not set here: they come from the list price and the supplier price of each product.</p>
      <SettingsForm s={num} />
      <h3>Daily routines</h3>
      <p className="mute">Four small jobs the agents run once a day, at the server&apos;s local time. Each one only reads, raises a notice or files a proposal for you; none can send, pay or approve anything. They need the app running as a Node server (not serverless). &quot;Run routines now&quot; runs all four at once; the compressed demo clock runs one marked demo run of each within about half a minute.</p>
      <RoutinesForm routines={ROUTINES} config={routineConfig(s)} lastRun={s.routineRuns ?? {}} />
      <h3>Assistant mode</h3>
      <p className="mute">The simplest way is your own subscription: put <code>AI_PROVIDER=plan</code> in <code>webapp/.env</code>, restart, and check with <code>npm run doctor</code>. No API key and no extra bill; calls count toward your plan&apos;s normal limits, with daily caps so that room stays for your own work.</p>
      <p className="mute">Or set <code>AI_BASE_URL</code>, <code>AI_MODEL</code> (and <code>AI_API_KEY</code> if the provider needs one) to let a language model read free-form buyer messages and polish drafts. Any OpenAI-compatible endpoint works, including a free local model. Without them, agents use rules and templates. Numbers, prices and claims never come from the model. See the <a href="/assurance">Assurance</a> page for calls, cost and safety counters.</p>
      <p className="mute">Each job can use its own model, even from another provider: <code>AI_MODEL_READER</code>, <code>AI_MODEL_WRITER</code>, <code>AI_MODEL_REVIEWER</code>, <code>AI_MODEL_THINKER</code>, with optional <code>AI_BASE_URL_&lt;ROLE&gt;</code> and <code>AI_API_KEY_&lt;ROLE&gt;</code>. A role without its own setting uses <code>AI_MODEL</code>.</p>
      <table><thead><tr><th>Role</th><th>Job</th><th>Model now</th><th>Provider</th></tr></thead><tbody>
        {route.map((r) => <tr key={r.role}><td>{r.role}</td><td className="mute">{r.job}</td><td>{r.model ?? <span className="mute">none: rules only</span>}{r.model && !r.own ? <span className="mute"> (default)</span> : null}</td><td className="mute">{r.provider ?? "-"}</td></tr>)}
      </tbody></table>
      <h3>Lead openers (ads and website form)</h3>
      <OpenersCard />
      <h3>WhatsApp: automatic first reply</h3>
      <GreetingCard />
      <h3>Bot Operasi</h3>
      <OpsBotCard />
    </div>
  );
}
