/** The owner chooses the footage for a day (Telegram or the Content page). The editor then cuts only those files ("only") or those first
 *  ("plus"); the agents may still flag a pick, but they never swap it out. Every choice is in the audit log. */
import type { Store } from "../types";
import { audit } from "../store";
import { decide } from "../governance";
import { platformById } from "../agents/content";
import { lineProduct, lineById } from "./lines";
import { ANGLES } from "./plan";
import { planEdit } from "./edit";
import { numbers, whyNotUsable, ownerOrder, footageFeedback } from "./pick";
import { ensureBrief, dayFor } from "./day";
import type { ContentAsset, ContentDay, FootagePick } from "./types";

const log = (d: ContentDay, who: string, text: string) => d.log.push({ t: new Date().toISOString(), who, text });
const label = (lib: ContentAsset[], ids: string[], first?: string) => { const n = numbers(lib); return ids.map((id) => `#${n.get(id) ?? "?"}${id === first ? " (opening)" : ""}`).join(", "); };

/** The angle whose shots fit the picked footage best (ties keep the day's angle). */
function angleFor(picks: ContentAsset[], current: ContentDay["angle"]): ContentDay["angle"] {
  const score = (a: (typeof ANGLES)[number]) => picks.filter((p) => [...a.hook, ...a.body].includes(p.shot)).length;
  return [...ANGLES].sort((a, b) => score(b) - score(a) || Number(b.id === current) - Number(a.id === current))[0].id;
}

export interface PickResult { day: ContentDay; refused: { id: string; no?: number; why: string }[]; switched?: string; reopened?: boolean }

/** Sets the day's footage. Files the editor cannot use are refused with the reason; the rest are kept in the owner's order. */
export function setFootage(s: Store, date: string, o: { ids: string[]; first?: string; mode: FootagePick["mode"]; by: string; slot?: number }): PickResult {
  const lib = s.contentAssets ?? [], nums = numbers(lib), refused: PickResult["refused"] = [], ids: string[] = [];
  for (const id of o.ids) {
    const a = lib.find((x) => x.id === id); if (!a) { refused.push({ id, why: "not in the library" }); continue; }
    const why = whyNotUsable(a); if (why) { refused.push({ id, no: nums.get(id), why }); continue; }
    if (!ids.includes(id)) ids.push(id);
  }
  const picks = ids.map((id) => lib.find((a) => a.id === id)!), footage = picks.filter((a) => a.kind !== "music");
  if (!footage.length && o.mode === "only") throw new Error(refused.length ? `None of these can be used: ${refused.map((r) => `#${r.no ?? "?"} ${r.why}`).join("; ")}` : "Pick at least one photo or clip");
  let d = dayFor(s, date, o.slot) ?? ensureBrief(s, date, { slot: o.slot });
  if (d.status === "editing") throw new Error("An edit is running now. Pick again when the preview arrives.");
  if (d.status === "approved" || d.status === "done") throw new Error("Today's content is already approved. Footage picks apply to the next day you edit.");
  const res: PickResult = { day: d, refused };
  // footage of one other product line: today's idea follows the footage (only before anything was edited)
  const lines = [...new Set(footage.map((a) => a.line).filter((l) => l !== "all"))];
  if (lines.length === 1 && lines[0] !== d.line && !d.versions.length && ["brief", "failed", "skipped"].includes(d.status)) {
    const line = lines[0] as ContentDay["line"]; d = ensureBrief(s, date, { slot: o.slot, force: true, line, angle: angleFor(footage, d.angle) });
    res.switched = `Today's idea now follows your footage: ${d.title}`; log(d, "Marketing", `${res.switched} (${lineById(line)?.name})`);
  }
  if (d.status === "awaiting-owner") {
    const p = s.proposals.find((x) => x.id === d.proposalId); if (p?.status === "pending") decide(s, p.id, "rejected", o.by, { reason: { code: "other", text: "owner chose other footage" } });
    d.status = "brief"; res.reopened = true; log(d, o.by === "owner" ? "Owner" : o.by, "Chose other footage; the waiting version was withdrawn");
  }
  const first = o.first && ids.includes(o.first) ? o.first : undefined;
  d.footage = { ids, first, mode: o.mode, by: o.by, at: new Date().toISOString() };
  log(d, o.by === "owner" ? "Owner" : o.by, `Footage chosen (${o.mode === "only" ? "only these" : "these first, then the library"}): ${label(lib, ownerOrder(d.footage), first)}`);
  audit(s, o.by, "content.footage", `${d.date}: ${o.mode} ${ids.join(", ")}${first ? ` first ${first}` : ""}`);
  res.day = d; return res;
}

/** Back to the editor choosing from the library. */
export function clearFootage(s: Store, date: string, by: string, slot?: number): ContentDay {
  const d = dayFor(s, date, slot); if (!d) throw new Error("No content planned for today yet");
  if (!d.footage) return d;
  delete d.footage; log(d, by === "owner" ? "Owner" : by, "Footage choice cleared; the editor chooses from the library");
  audit(s, by, "content.footage", `${d.date}: cleared`); return d;
}

/** How long each video can be with the chosen footage, against the platform's minimum. */
export function footageFit(s: Store, d: ContentDay): { platform: string; name: string; seconds: number; min: number; max: number; ok: boolean }[] {
  const lib = s.contentAssets ?? [], prod = lineProduct(d.line, s.products);
  return d.platforms.filter((p) => platformById(p.platform).kind === "video").map((p) => {
    const pl = platformById(p.platform), plan = planEdit(d, prod, p.platform, "A", lib), min = pl.secMin ?? 0, max = pl.secMax ?? 60;
    // clips keep their length; a cut that only reaches the minimum by stretching text scenes and the end card is reported as short
    const real = plan.slots.filter((x) => x.role !== "card" && x.role !== "end").reduce((a, x) => a + x.dur, 0) + 2.5;
    return { platform: p.platform, name: pl.name, seconds: +plan.seconds.toFixed(1), min, max, ok: plan.seconds >= min - 0.05 && real >= Math.min(min, 6) };
  });
}

/** What the owner chose, in words, with how long each video can be. Used by Telegram and the Content page. */
export function pickSummary(s: Store, d: ContentDay, refused: PickResult["refused"] = []): string {
  const lib = s.contentAssets ?? [], fp = d.footage; if (!fp) return "The editor chooses the footage from the library.";
  const ids = ownerOrder(fp), music = ids.map((id) => lib.find((a) => a.id === id)).find((a) => a?.kind === "music"), nums = numbers(lib);
  const vis = ids.filter((id) => lib.find((a) => a.id === id)?.kind !== "music");
  const fit = footageFit(s, d), short = fit.filter((f) => !f.ok);
  return [
    `Using ${vis.length} file(s): ${label(lib, vis, fp.first)}${fp.mode === "plus" ? ", then the library fills the gaps" : ""}.`,
    music ? `Music: #${nums.get(music.id)} ${music.original}.` : fp.mode === "only" ? "Music: none picked, so the clips keep their own sound (send /footage music to pick a track)." : "Music: from the library.",
    ...refused.map((r) => `Not used: #${r.no ?? "?"}, ${r.why}.`),
    ...fit.map((f) => `${f.name}: about ${f.seconds} s (${f.min} to ${f.max} s)${f.ok ? "" : " - too little footage"}`),
    short.length ? "There is too little footage for the platforms marked above. Send or pick more, or let the library fill the gaps." : "",
  ].filter(Boolean).join("\n");
}

/** Clip numbers in a change request ("tanpa klip 4", "pakai klip 2 untuk pembuka", "only clip 1 and 3") applied to the day's footage. */
export function footageChange(s: Store, d: ContentDay, text: string, by: string): { understood: string[]; problems: string[] } {
  const f = footageFeedback(text); if (!f) return { understood: [], problems: [] };
  const lib = s.contentAssets ?? [], nums = numbers(lib), byNo = (n: number) => lib.find((a) => nums.get(a.id) === n), problems: string[] = [], understood: string[] = [];
  const ok = (n: number) => { const a = byNo(n); if (!a) { problems.push(`#${n} is not in the library`); return undefined; } const w = whyNotUsable(a); if (w) { problems.push(`#${n} cannot be used: ${w}`); return undefined; } return a.id; };
  const used = [...new Set((d.versions.find((v) => v.id === d.chosen)?.renders ?? []).flatMap((r) => r.plan.slots.map((x) => x.assetId)).filter((x): x is string => !!x))];
  let fp: FootagePick = d.footage ? { ...d.footage, ids: [...d.footage.ids] } : { ids: used, mode: "plus", by, at: "" };
  if (f.only) { const ids = f.only.map(ok).filter((x): x is string => !!x); if (ids.length) { fp = { ...fp, ids, mode: "only", first: ids.includes(fp.first ?? "") ? fp.first : undefined }; understood.push(`only ${ids.map((id) => `#${nums.get(id)}`).join(", ")}`); } }
  for (const n of f.remove) {
    const a = byNo(n); if (!a) { problems.push(`#${n} is not in the library`); continue; }
    fp.ids = fp.ids.filter((x) => x !== a.id); if (fp.first === a.id) fp.first = undefined;
    d.params = { ...d.params, avoid: [...new Set([...(d.params.avoid ?? []), a.id])] }; understood.push(`without #${n}`);
  }
  if (f.first !== undefined) { const id = ok(f.first); if (id) { if (!fp.ids.includes(id)) fp.ids.unshift(id); fp.first = id; understood.push(`#${f.first} opens the video`); } }
  if (!understood.length) return { understood, problems };
  if (fp.mode === "only" && !fp.ids.some((id) => lib.find((a) => a.id === id)?.kind !== "music")) { fp.mode = "plus"; problems.push("no chosen footage left, so the library fills in"); }
  d.footage = { ...fp, by, at: new Date().toISOString() };
  audit(s, by, "content.footage", `${d.date}: change request ${understood.join(", ")}`);
  return { understood, problems };
}

/** Picks the board flagged on the final cut (quality note, or a failed check on that file). They stay in; the owner decides. */
export function flaggedPicks(s: Store, d: ContentDay): string[] {
  const fp = d.footage, v = d.versions.find((x) => x.id === d.chosen); if (!fp || !v) return [];
  const lib = s.contentAssets ?? [], nums = numbers(lib), out: string[] = [];
  for (const id of fp.ids) {
    const a = lib.find((x) => x.id === id); if (!a) continue;
    const fails = v.reviews.flatMap((r) => r.checks.filter((c) => !c.ok && c.id.startsWith(`${id}:`)).map((c) => `${r.role}: ${c.note}`));
    const why = [...(a.quality.level === "warn" ? a.quality.flags.slice(0, 1) : []), ...fails.slice(0, 2)];
    if (why.length) out.push(`#${nums.get(id)} ${why.join("; ")}`);
  }
  return out;
}
