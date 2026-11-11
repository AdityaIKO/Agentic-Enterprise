import { load } from "@/lib/store";
import { HANDLERS } from "@/lib/agents/bus";

export const dynamic = "force-dynamic";

export default function Activity() {
  const s = load(); const ev = [...(s.events ?? [])].reverse().slice(0, 100);
  return (
    <div>
      <h2>Agent activity</h2>
      <p className="lead">How agents learn what the others did. When something happens, an event is recorded and every subscribed agent reacts: it may update its memory or raise a notice for you. None of this commits the business; commitments are still proposals you approve.</p>
      <h3>Who listens to what</h3>
      <table><thead><tr><th>Agent</th><th>Reacts to</th></tr></thead><tbody>{HANDLERS.map((h) => <tr key={h.agent}><td>{h.agent}</td><td>{h.on.join(", ")}</td></tr>)}</tbody></table>
      <h3>Latest events ({ev.length})</h3>
      <table><thead><tr><th>Time</th><th>Event</th><th>From</th><th>Reacted</th><th>Notices</th></tr></thead><tbody>
        {ev.map((e) => <tr key={e.id}><td className="mute">{e.t.slice(0, 16).replace("T", " ")}</td><td>{e.type}</td><td>{e.source}</td><td className="mute">{e.handledBy.join(", ") || "-"}</td><td>{e.notices.join(" ") || ""}</td></tr>)}
        {!ev.length && <tr><td className="mute" colSpan={5}>No events yet. Add an inquiry, a freight quote or change a supplier.</td></tr>}
      </tbody></table>
    </div>
  );
}
