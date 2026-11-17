import { load } from "@/lib/store";
import { SettingsForm } from "@/components/Actions";
import { RoutinesForm } from "@/components/OfficeControls";
import { ROUTINES, routineConfig } from "@/lib/routines";

export const dynamic = "force-dynamic";

export default function Settings() {
  const s = load();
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
      <p className="mute">Set <code>AI_BASE_URL</code>, <code>AI_MODEL</code> (and <code>AI_API_KEY</code> if the provider needs one) to let a language model read free-form buyer messages and polish drafts. Any OpenAI-compatible endpoint works, including a free local model. Without them, agents use rules and templates. Numbers, prices and claims never come from the model. See the <a href="/assurance">Assurance</a> page for calls, cost and safety counters.</p>
    </div>
  );
}
