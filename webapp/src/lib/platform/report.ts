/** The weekly system report (workstream 6). Plain language, for the owner, built from rules first:
 *  agents off or close to their goal and what moved since last week, his decisions per agent, the model calls, and the approval-model check.
 *  With a model configured, the thinker may rewrite the same facts into shorter prose; it is never shown new facts,
 *  and the rules' version is kept if the rewrite fails validation. Only counts and percentages go in, never prices or buyer text. */
import type { Store } from "../types";
import { aiJson, obj, str, type AiConfig, type Transport } from "../ai/gateway";
import { withBrief } from "../agents/briefs";
import { audit } from "../store";
import { platform, decisionsByWeek, weekOf, type Snapshot } from "./history";
import { evaluateApproval, chooseModels } from "./routing";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const STATUS_WORD = { ok: "on goal", watch: "close to the line", off: "off goal", no_data: "not enough data" } as const;

function snapshotNear(snaps: Snapshot[], date: string): Snapshot | undefined { return [...snaps].reverse().find((x) => x.date <= date); }

/** The report's facts, one plain line each, grouped. */
export function reportFacts(s: Store, now = Date.now()): { week: string; sections: { title: string; lines: string[] }[] } {
  const today = new Date(now).toISOString().slice(0, 10), week = weekOf(today), lastWeek = new Date(Date.parse(week) - 7 * 86400000).toISOString().slice(0, 10);
  const snaps = platform(s).snapshots ?? [], cur = snapshotNear(snaps, today), prev = snapshotNear(snaps, new Date(Date.parse(today) - 7 * 86400000).toISOString().slice(0, 10));
  const sections: { title: string; lines: string[] }[] = [];

  const goals: string[] = [];
  if (!cur) goals.push("No scorecard saved yet. The end-of-day routine saves one each evening.");
  else {
    const bad = cur.cards.filter((c) => c.status === "off" || c.status === "watch");
    goals.push(bad.length ? `${bad.length} of ${cur.cards.length} agents need a look:` : `All ${cur.cards.length} agents with data are on goal.`);
    for (const c of bad) for (const sc of c.scores.filter((x) => x.status === "off" || x.status === "watch")) goals.push(`${c.agent}: ${sc.label} is ${sc.shown} (${STATUS_WORD[sc.status]}).`);
    if (prev && prev.date !== cur.date) {
      const moved: string[] = [];
      for (const c of cur.cards) { const pc = prev.cards.find((x) => x.id === c.id); if (pc && pc.status !== c.status) moved.push(`${c.agent} went from ${STATUS_WORD[pc.status]} to ${STATUS_WORD[c.status]}.`); }
      goals.push(...(moved.length ? moved : [`No agent changed status since ${prev.date}.`]));
    } else goals.push("No scorecard from a week ago yet, so no comparison.");
    const empty = cur.cards.filter((c) => c.status === "no_data").length; if (empty) goals.push(`${empty} agent(s) have too little data to measure.`);
  }
  sections.push({ title: "Goals", lines: goals });

  const rows = decisionsByWeek(s, 2, now), thisW = rows.filter((r) => r.week === week), lastW = rows.filter((r) => r.week === lastWeek);
  const sum = (rs: typeof rows, k: "approved" | "edited" | "rejected" | "made") => rs.reduce((a, r) => a + r[k], 0);
  const dec: string[] = [];
  const decided = sum(thisW, "approved") + sum(thisW, "edited") + sum(thisW, "rejected");
  dec.push(`This week the agents made ${sum(thisW, "made")} proposal(s). You decided ${decided}: ${sum(thisW, "approved")} approved as written, ${sum(thisW, "edited")} edited then approved, ${sum(thisW, "rejected")} rejected.`);
  const lastDecided = sum(lastW, "approved") + sum(lastW, "edited") + sum(lastW, "rejected"); if (lastW.length) dec.push(`Last week you decided ${lastDecided}.`);
  for (const r of thisW.filter((x) => x.rejected >= 2 || (x.rejected + x.edited) / Math.max(1, x.approved + x.edited + x.rejected) >= 0.5 && x.approved + x.edited + x.rejected >= 3)) dec.push(`${r.agent}: ${r.rejected} rejected and ${r.edited} edited out of ${r.approved + r.edited + r.rejected}. Worth checking its rules.`);
  const pending = s.proposals.filter((p) => p.status === "pending").length; dec.push(`${pending} proposal(s) are waiting for you now.`);
  sections.push({ title: "Your decisions", lines: dec });

  const ev = evaluateApproval(s);
  sections.push({ title: "Approval model", lines: ev.ready ? [`Tested on your newest ${ev.test} decisions after learning from ${ev.train}: right ${pct(ev.model!.accuracy)} of the time, against ${pct(ev.baseline!.accuracy)} for one overall rate.`, ev.note] : [ev.note] });

  const choices = chooseModels(s, 7, now), ml: string[] = [];
  if (!choices.length) ml.push("No model calls saved this week (offline mode, or no model in .env).");
  for (const c of choices) { const tot = c.models.reduce((a, m) => a + m.calls, 0), fail = c.models.reduce((a, m) => a + m.calls * m.failRate, 0); ml.push(`${c.role}: ${tot} call(s), ${pct(tot ? fail / tot : 0)} failed or fell back to the rules. ${c.note}`); }
  sections.push({ title: "Models", lines: ml });
  return { week, sections };
}

export const factsText = (f: ReturnType<typeof reportFacts>) => [`Week of ${f.week}`, ...f.sections.flatMap((x) => ["", x.title, ...x.lines.map((l) => `- ${l}`)])].join("\n");

/** Builds the report (does not save it). With a model, the thinker may rewrite it; otherwise the rules' text stands. */
export async function weeklyReport(s: Store, o: { now?: number; cfg?: AiConfig | null; transport?: Transport } = {}) {
  const f = reportFacts(s, o.now), rules = factsText(f);
  const r = await aiJson<{ text: string } | null>("platform.weekly_report", {
    system: withBrief("Division 7", ["You write the weekly system report for the owner of a small export company. He is not a programmer.",
      "Rewrite the facts below as a short report: at most eight sentences, plain words, no headings, no bullet points, no dashes used as punctuation.",
      "Use only the facts given. Do not add numbers, causes or advice that are not in them. Lead with what needs his attention.",
      'Return JSON only: {"text": the report}'].join("\n")),
    user: rules,
    validate: (x) => obj<{ text: string }>({ text: str(1500) })(x),
    fallback: null, role: "thinker", cfg: o.cfg, transport: o.transport,
  });
  // a rewrite that brings in a number the facts did not have is dropped
  const nums = (t: string) => new Set(t.match(/\d+(\.\d+)?/g) ?? []), known = nums(rules);
  const byModel = !!r.value && [...nums(r.value.text)].every((n) => known.has(n));
  const text = byModel ? `${r.value!.text}\n\n${rules}` : rules;
  return { week: f.week, t: new Date(o.now ?? Date.now()).toISOString(), text, byModel };
}
export type WeeklyReport = Awaited<ReturnType<typeof weeklyReport>>;

/** Keeps the last 26 reports, one per week. */
export function saveReport(s: Store, rep: WeeklyReport) {
  const p = platform(s); p.reports = [...(p.reports ?? []).filter((x) => x.week !== rep.week), rep].slice(-26);
  audit(s, "Division 7", "platform.report", `weekly report for ${rep.week}${rep.byModel ? " (rewritten by the model)" : ""}`);
}
