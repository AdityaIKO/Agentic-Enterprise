/** The daily content pipeline: brief, edit (two versions), team review, one revision, final renders for every platform, a proposal for the owner,
 *  and at each posting time the upload (where KCMAS is connected and switched on) or a ready-to-post package. Up to two different posts a day, each cut for
 *  every platform. Nothing goes out without the owner's OK: given one by one, or once for all with the autopilot, which holds back what fails a required check.
 *  Long renders run in this server process, one at a time; every state change goes through transact(). */
import fs from "node:fs";
import path from "node:path";
import type { Store } from "../types";
import { transact, update, load, propose, audit } from "../store";
import { decide } from "../governance";
import { emit } from "../agents/bus";
import { PLATFORMS, platformById, LANGS, type PlatformId } from "../agents/content";
import { lineProduct, lineById } from "./lines";
import { makeBrief, contentSettings, needsNow, dayFor, daysOn, dayNow, extraTimes, MAX_POSTS } from "./plan";
import { planEdit, applyFeedback } from "./edit";
import { footageChange, flaggedPicks } from "./footage";
import { learnTaste, insightsDue } from "./learn";
import { renderPlan, logoFile } from "./render";
import { checkOut, lookOut, readInsights, sendOut, wayOut, type Posted } from "./publish";
import { handPosts, type HandPost } from "./byhand";
import { connections } from "./social";
import { canAuto, NET, TWIN } from "./channels";
import { metaConfig } from "../meta/graph";
import { editorReview, assetReview, marketingReview, complianceReview, pictureReview, supervise, versionScore, boardLine, dayCaption, langsOf, postCaption, holds, wordsOf } from "./review";
import { byHandTags, hookFor, videoText } from "./copy";
import { settle, think } from "./idea";
import { saidBefore, writeCopy } from "./writer";
import { see, sightTick } from "./sight";
import { shownOn } from "./recall";
import { usable } from "./assets";
import { linguistReview, brandReview, visualReview, lookAtAssets, lookAtFinal, type CaptionCache } from "./board";
import { hushTick, ownSound } from "./hush";
import { besideIt, closedFor, coverOf, freshWords, renderOf, repeatNote, repeats, whereabouts, type Closed } from "./covers";
import { ACCOUNT_MIN, apart, daysBack, dueAt, inOrder, stillGoes, timetable, whenOut, type Planned } from "./late";
import { stayAwake } from "./awake";
import { dirs, mediaPath, rel, ensureDirs } from "./media";
import { zip } from "./zip";
import { tidy } from "./tidy";
import { binDue, eraseAssets } from "./library";
import type { ContentAsset, ContentDay, EditParams, EditPlan, Render, Review, Version } from "./types";

// ---------------------------------------------------------------- time (server local time; the app sets Jakarta time by default)
export const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const localHHMM = (d = new Date()) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

// ---------------------------------------------------------------- notifications (the Telegram bot subscribes; the app works without it)
type Note = { kind: "brief" | "ready" | "package" | "failed" | "changes" | "published" | "publish_failed" | "auto"; url?: string; error?: string; day: ContentDay; platform?: PlatformId; files?: string[]; captions?: { lang: string; name: string; text: string }[]; understood?: string[] };
const g = globalThis as unknown as { __contentListeners?: ((n: Note) => void)[]; __contentJob?: { dayId: string; since: number; remake?: boolean; who?: string /* the expert at work, for the studio office */ } | null; __thinking?: Set<string>; __remade?: Set<string>; __covers?: Map<string, number>; __checking?: Set<string>; __insightsAt?: number; __binAt?: number; __sending?: Set<string>; __looking?: Set<string> };
/** The way out, in one place so a test can stand in for the networks. */
export const outlet = { connections: () => connections(), send: sendOut, look: lookOut, check: checkOut, now: () => Date.now() };
export const onContent = (fn: (n: Note) => void) => { (g.__contentListeners ??= []).push(fn); };
const notify = (n: Note) => { for (const fn of g.__contentListeners ?? []) { try { fn(n); } catch { /* a listener must never break the pipeline */ } } };
export const jobRunning = () => g.__contentJob ?? null;

export const log = (d: ContentDay, who: string, text: string) => d.log.push({ t: new Date().toISOString(), who, text });
export { dayFor, daysOn, dayNow };

/** Today's brief, made once (or again on request, before editing starts). */
export function ensureBrief(s: Store, date: string, o: { force?: boolean; line?: ContentDay["line"]; angle?: ContentDay["angle"]; slot?: number; extra?: string } = {}): ContentDay {
  const days = (s.contentDays ??= []), old = dayFor(s, date, o.slot);
  if (old && !o.force) return old;
  if (old && !["brief", "failed", "skipped"].includes(old.status)) throw new Error("Editing has started; ask for changes instead");
  const d = makeBrief(s, date, new Date().toISOString(), { line: o.line, angle: o.angle, slot: o.slot, extra: o.extra ?? (old?.extra ? localHHMM(new Date(outlet.now())) : undefined) }); if (o.line || o.angle) d.asked = true;
  if (old?.footage) d.footage = old.footage;                                   // the owner's footage stays with the day when the idea changes
  if (old) days.splice(days.indexOf(old), 1, d); else days.unshift(d);
  if (days.length > 240) days.length = 240;
  audit(s, "Marketing", "content.brief", `${d.date}: ${d.title}`); emit(s, "content.brief", "Content studio agent", { date: d.date, line: d.line, angle: d.angle });
  return d;
}

/** One more post today, on top of the plan, because the owner asks for it. It gets its own idea and its own times. */
export function extraPost(s: Store, o: { line?: ContentDay["line"]; angle?: ContentDay["angle"] } = {}, now = new Date(outlet.now())): ContentDay {
  const date = localDate(now), slot = Math.max(contentSettings(s).perDay, ...daysOn(s, date).map((d) => d.slot ?? 1)) + 1, hhmm = localHHMM(now);
  if (slot > MAX_POSTS) throw new Error(`${MAX_POSTS} posts a day are the most. More would crowd your accounts, and Instagram may stop them.`);
  if (!(s.contentAssets ?? []).some((a) => a.kind !== "music" && !a.archived && a.rights && a.quality.level !== "bad" && (!o.line || a.line === o.line || a.line === "all"))) throw new Error("There are no photos or clips for this product yet. Add some in the Library first.");
  if (!extraTimes(s, date, hhmm, slot).length) throw new Error("It is too late for one more post today. Tomorrow's posts are made in the morning.");
  return ensureBrief(s, date, { ...o, slot, extra: hhmm });
}

const product = (s: Store, d: ContentDay) => lineProduct(d.line, s.products);
function reviews(s: Store, d: ContentDay, rs: Render[], variant: "A" | "B") {
  const lib = s.contentAssets ?? [], p = product(s, d), cfg = contentSettings(s);
  return [editorReview(rs, variant, lib), assetReview(rs, variant, lib, d.date), marketingReview(rs, variant, d, p, cfg.lineLangs[d.line] ?? ["en"]), complianceReview(rs, variant, d, p, s.settings), pictureReview(rs, variant, lib, d.footage?.ids ?? [])];
}
/** The whole board on one version: the four checklists, then the Linguist, Brand and Visual check experts. The visual check first looks at
 *  any footage it has not seen (stored on the asset), and on the final cut also at frames of the finished video. */
async function boardFor(d: ContentDay, rs: Render[], variant: "A" | "B", o: { logo?: string; captions: CaptionCache; final?: boolean }): Promise<Review[]> {
  const looks = await lookAtAssets(rs, load().contentAssets ?? []);
  const skipped = Array.isArray(looks) ? null : looks.skipped;
  if (Array.isArray(looks) && looks.length) transact((st) => { for (const l of looks) { const a = st.contentAssets?.find((x) => x.id === l.id); if (a) a.vision = { at: new Date().toISOString(), model: l.model, ...l.look }; } });
  const s = load(), lib = s.contentAssets ?? [];
  const fin = o.final && !skipped ? await lookAtFinal(rs) : undefined;
  return [...reviews(s, d, rs, variant), await linguistReview(rs, variant, d, product(s, d), s.settings, o.captions), brandReview(rs, variant, lib, o.logo), visualReview(rs, variant, lib, skipped, fin)];
}
async function version(d: ContentDay, id: string, variant: "A" | "B", round: number, rs: Render[], o: Parameters<typeof boardFor>[3]): Promise<Version> {
  const rv = await boardFor(d, rs, variant, o); return { id, variant, round, renders: rs, reviews: rv, score: versionScore(rv).score, createdAt: new Date().toISOString() };
}
export const MAX_REVISIONS = 2;

const step = (who: string) => { if (g.__contentJob) g.__contentJob.who = who; };
/** Before the first cut: the picture expert looks at what nobody has looked at, the idea maker decides (when it has not yet), the headline is checked against the
 *  pictures, and the copywriter writes. Nothing here can stop an edit: whoever does not answer is replaced by the rules. */
async function prepare(dayId: string) {
  const day = () => load().contentDays!.find((x) => x.id === dayId)!, d = day(), tell = (who: string, text: string) => transact((s) => log(s.contentDays!.find((x) => x.id === dayId)!, who, text));
  try {
    step("eye"); const ids = [...new Set([...(d.footage?.ids ?? []), ...(d.footage?.mode === "only" ? [] : usable(load().contentAssets ?? [], { line: d.line }).map((a) => a.id))])], r = await see({ ids, max: 14 }); if (r.seen) tell("Picture expert", `Looked at ${r.seen} new ${r.seen === 1 ? "file" : "files"}`); else if (r.skipped && ids.some((id) => !load().contentAssets?.find((a) => a.id === id)?.sight)) tell("Picture expert", `Could not look at the new files (${r.skipped.slice(0, 120)}); your labels count`);
    if (!d.versions.length || d.recheck) {
      step("idea"); if (!d.idea && !d.versions.length) await think(dayId, { remake: other });
      transact((s) => { let x = s.contentDays!.find((y) => y.id === dayId)!; delete x.recheck; const y = settle(s, x); if (y.to && x.versions.length) return; if (y.to) x = other(s, x, y.to); if (y.text) log(x, "Idea maker", y.text); });
    }
  } catch (e) { tell("Supervisor", `Went on with the rules (${(e as Error).message.slice(0, 120)})`); }
  await words(dayId);
}
/** Another idea for the same post, made in place: its number, its times and its history stay. */
function other(s: Store, d: ContentDay, to: { line: ContentDay["line"]; angle: ContentDay["angle"] }): ContentDay {
  const n = makeBrief(s, d.date, d.createdAt, { ...to, slot: d.slot }); Object.assign(d, { line: n.line, angle: n.angle, title: n.title, why: n.why, needs: n.needs, langs: n.langs, params: { ...n.params, ...(d.params.hookSkip ? { hookSkip: d.params.hookSkip } : {}) } }); delete d.copy; return d;
}
/** The copywriter's sentences for the opening line a post has now. Asked again only when the opening line changed. */
async function words(dayId: string) {
  step("writer"); try {
    const s = load(), d = s.contentDays!.find((x) => x.id === dayId)!, p = product(s, d); if (d.copy?.by === "model" && wordsOf(d, p).lines) return;
    const v = planEdit(d, p, d.platforms.find((x) => platformById(x.platform).kind === "video")?.platform ?? d.platforms[0].platform, "A", s.contentAssets ?? []), shows = [...new Set(v.slots.map((x) => s.contentAssets?.find((a) => a.id === x.assetId)?.sight?.shows).filter((x): x is string => !!x))].slice(0, 4);
    const copy = await writeCopy(d, p, s.settings, { shows, before: saidBefore(s.contentDays ?? [], d.id, (x) => product(s, x)) });
    transact((st) => { const x = st.contentDays!.find((y) => y.id === dayId)!; x.copy = copy; log(x, "Copywriter", copy.by === "model" ? `Wrote the texts in ${langsOf(x).map((l) => LANGS.find((y) => y.id === l)?.name.replace(/.*\((.*)\)/, "$1") ?? l).join(", ")}${copy.notes.length ? ` (${copy.notes.join("; ").slice(0, 240)})` : ""}` : `Uses the fixed sentences (${copy.notes.at(-1)?.slice(0, 160) ?? ""})`); });
  } catch { /* the fixed sentences are there */ }
  step("editor");
}

/** Edits a day end to end. Safe to call when a job is running (returns false). */
export async function runEdit(dayId: string): Promise<boolean> {
  if (g.__contentJob) return false;
  g.__contentJob = { dayId, since: Date.now() };
  try {
    const start = transact((s) => { const d = (s.contentDays ?? []).find((x) => x.id === dayId); if (!d || !["brief", "changes", "failed"].includes(d.status)) return null; d.status = "editing"; log(d, "Editor", "Editing started"); return { round: d.versions.length ? Math.max(...d.versions.map((v) => v.round)) + 1 : 1 }; });
    if (!start) return false;
    await prepare(dayId);
    let s = load(); const d0 = s.contentDays!.find((x) => x.id === dayId)!, prod = product(s, d0), lib = seenToday(s, d0);
    // what is out already stays as it went out; only the rest is made (again)
    const gone = d0.platforms.map((p) => p.platform).filter((p) => whereabouts(d0, p, localDate(new Date(outlet.now()))) === "out").map((p) => renderOf(d0, p)).filter((r): r is Render => !!r), todo = d0.platforms.map((p) => p.platform).filter((p) => !gone.some((r) => r.platform === p));
    const vids = todo.filter((p) => platformById(p).kind === "video"), imgs = todo.filter((p) => platformById(p).kind === "image");
    // which files may not open a post in a place: they opened another one on the same social media, or open this idea there in another place
    const shut = new Map<PlatformId, Closed>(), closed = (p: PlatformId) => { let x = shut.get(p); if (!x) shut.set(p, x = closedFor(s, d0, p, d0.date)); return x; };
    const bars = (p: PlatformId, made: Render[]) => { const hard = new Set<string>(), soft = new Set<string>(closed(p).before), seen = shownOn(s, d0, p); for (const q of [p, ...todo.filter((x) => TWIN[x] === p)]) { const b = besideIt([...made, ...gone], q, lib); for (const id of [...closed(q).ids, ...b.never]) hard.add(id); for (const id of b.rather) soft.add(id); } return { hard, soft, seen }; };
    const marked = (plan: EditPlan, p: PlatformId, made: Render[]): EditPlan => { const { repeat: _, ...rest } = plan, why = repeatNote(p, plan.slots[0]?.assetId, closed(p), besideIt([...made, ...gone], p, lib).never); return { ...rest, platform: p, ...(why ? { repeat: why } : {}) }; };
    const leads = [vids[0], imgs[0]].filter((x): x is PlatformId => !!x); if (!leads.length) throw new Error("No platforms chosen");
    let round = start.round; const base = path.join(dirs.renders, dayId);
    const logo = logoFile(contentSettings(s).logo);
    const cut = async (variant: "A" | "B", params: EditParams, platforms: PlatformId[], tag: string, cache: Render[] = []) => {
      const out: Render[] = [], made = new Map<PlatformId, Render>(cache.filter((r) => r.plan.variant === variant && r.file && !r.error).map((r) => [r.platform, r]));
      // twins (Instagram reel and Facebook reel) share one file, so the second one costs nothing
      for (const p of [...platforms].sort((a, b) => Number(!!TWIN[a]) - Number(!!TWIN[b]))) { const t = TWIN[p] ? made.get(TWIN[p]!) : undefined, others = [...made.values()], r: Render = t ? { ...t, platform: p, plan: marked(t.plan, p, others) } : await renderPlan(marked(planEdit(d0, prod, p, variant, lib, params, bars(p, others)), p, others), lib, path.join(base, tag), { logo }); out.push(r); made.set(p, r); }
      return out;
    };
    const captions: CaptionCache = new Map(), board = { logo, captions }, paramsOf = new Map<string, EditParams>(), said: string[] = [];
    const libNow = () => load().contentAssets ?? [], keep = d0.footage?.ids ?? [];
    if (d0.footage) transact((st) => { const d = st.contentDays!.find((x) => x.id === dayId)!; log(d, "Editor", `Cutting ${d0.footage!.mode === "only" ? "only the footage you chose" : "your footage first, then the library"} (${d0.footage!.ids.length} file(s))`); });
    // round 1 (or a change round): two versions of the lead video and picture
    const first = round === 1 ? (["A", "B"] as const) : (["A"] as const), tried: Version[] = [];
    for (const v of first) { const x = await version(d0, `V${round}${v}`, v, round, await cut(v, d0.params, leads, `r${round}-${v}`), board); paramsOf.set(x.id, d0.params); tried.push(x); }
    let revisions = 0, pick = supervise(tried, { library: libNow(), params: d0.params, canRevise: true, keep });
    // the Supervisor sends the chosen cut back with the board's fixes, up to MAX_REVISIONS times, and stops when editing cannot fix what is left
    while (pick.revise && revisions < MAX_REVISIONS) {
      said.push(...pick.notes.slice(0, -1));
      const params = { ...paramsOf.get(pick.chosen.id)!, ...pick.revise }; round++; revisions++;
      const again = await version(d0, `V${round}${pick.chosen.variant}`, pick.chosen.variant, round, await cut(pick.chosen.variant, params, leads, `r${round}-${pick.chosen.variant}`), board);
      paramsOf.set(again.id, params); tried.push(again);
      pick = supervise([pick.chosen, again], { library: libNow(), params, canRevise: revisions < MAX_REVISIONS, keep });
    }
    said.push(...pick.notes.slice(0, -1).filter((n) => !/^Asked the editor/.test(n)));
    // the chosen cut, delivered for every platform, then the board once more on everything (with frames of the finished video)
    const variant = pick.chosen.variant, rest = todo.filter((p) => !leads.includes(p)), order = (r: Render) => d0.platforms.findIndex((x) => x.platform === r.platform);
    let params = paramsOf.get(pick.chosen.id)!;
    const all = async (prm: EditParams, renders: Render[], tag: string) => [...renders, ...(rest.length ? await cut(variant, prm, rest, tag, renders) : [])].sort((a, b) => order(a) - order(b));
    let finals = await all(params, pick.chosen.renders, `r${round}-${variant}-all`);
    let final = await version(d0, `V${round}F`, variant, round, finals, { ...board, final: true }), sup = supervise([final], { library: libNow(), params, canRevise: revisions < MAX_REVISIONS, keep });
    if (sup.revise && !versionScore(final.reviews).pass) {                          // a platform-specific failure: one more full cut with the fix
      said.push(sup.notes[1]); params = { ...params, ...sup.revise }; round++;
      finals = (await cut(variant, params, todo, `r${round}-${variant}-all`)).sort((a, b) => order(a) - order(b));
      const again = await version(d0, `V${round}F`, variant, round, finals, { ...board, final: true });
      const better = versionScore(again.reviews).pass || again.score >= final.score;
      if (better) { tried.push(final); final = again; } else { tried.push(again); finals = final.renders; params = paramsOf.get(pick.chosen.id)!; said.push("The extra cut was not better; kept the earlier one."); }
      sup = supervise([final], { library: libNow(), params, canRevise: false, keep });
    }
    final.reviews.push(sup.review); if (gone.length) final.renders = [...final.renders, ...gone].sort((a, b) => order(a) - order(b));
    transact((st) => {
      const d = st.contentDays!.find((x) => x.id === dayId)!; d.versions.push(...tried, final); d.chosen = final.id; d.params = params;
      tried.forEach((v) => log(d, "Editor", `Version ${v.id}: score ${v.score}`)); said.forEach((n) => log(d, "Supervisor", n));
      log(d, "Supervisor", `Board on the final cut (${finals.length} platforms): ${boardLine(final.reviews)}`);
      const flagged = flaggedPicks(st, d); if (flagged.length) log(d, "Supervisor", `Footage you chose that the board flagged (kept in, your call): ${flagged.join(" | ")}. Replace it or say "tanpa klip N".`); sup.notes.slice(1).forEach((n) => log(d, "Supervisor", `Final check: ${n[0].toLowerCase()}${n.slice(1)}`));
      const pass = versionScore(final.reviews).pass, files = finals.filter((r) => r.file).length;
      const prop = propose(st, { agent: "Content studio agent", level: 2, title: `Post today's content${daysOn(st, d.date).length > 1 || d.slot ? `, post ${d.slot ?? 1}` : ""}: ${d.title} (${d.platforms.length} platforms)`,
        summary: `${pass ? "All required checks pass." : "Some required checks FAIL, see the notes."} Posting times: ${d.platforms.map((p) => `${platformById(p.platform).name} ${p.time}`).join(", ")}. Captions in ${d.langs.map((l) => LANGS.find((x) => x.id === l)?.name ?? l).join(", ")}. ${d.test ? "Made from TEST footage." : ""}`.trim(),
        detail: `${files} file(s) ready. ${autoText(st, d)}\n${said[0] ?? pick.notes[0]} ${boardLine(final.reviews)}.`, action: { type: "publish_content", data: { dayId: d.id, versionId: final.id } } });
      d.proposalId = prop.id; d.status = "awaiting-owner"; log(d, "Supervisor", `Sent to the owner for approval (${prop.id})`);
      emit(st, "content.ready", "Content studio agent", { date: d.date, proposalId: prop.id }); standingOk(st, d, final); earlierYes(st, d, final);
    });
    const done = load().contentDays!.find((x) => x.id === dayId)!; notify({ kind: done.status === "approved" ? "auto" : "ready", day: done });
    return true;
  } catch (e) {
    transact((s) => { const d = s.contentDays?.find((x) => x.id === dayId); if (d) { d.status = "failed"; log(d, "Editor", `Failed: ${(e as Error).message.slice(0, 300)}`); } audit(s, "Content studio agent", "content.failed", `${dayId}: ${(e as Error).message.slice(0, 200)}`); });
    const d = load().contentDays?.find((x) => x.id === dayId); if (d) notify({ kind: "failed", day: d });
    return false;
  } finally { g.__contentJob = null; }
}

/** Files of the chosen version that could not be made, for example because the video program stopped. */
export const brokenOf = (d: ContentDay): Render[] => (["awaiting-owner", "approved", "done"].includes(d.status) ? d.versions.find((v) => v.id === d.chosen)?.renders.filter((r) => r.error || !r.file) ?? [] : []);
/** Makes only the broken files of a day again, with the same cut, and has the board look once more. What was fine stays as it is. A post of today that is
 *  fine now goes the way it would have gone: out by itself, or to the owner. Returns how many files came out of it. */
export async function remake(dayId: string): Promise<number> {
  if (g.__contentJob) return 0; g.__contentJob = { dayId, since: Date.now(), remake: true };
  try {
    const s = load(), d0 = s.contentDays?.find((x) => x.id === dayId), v0 = d0?.versions.find((v) => v.id === d0.chosen), bad = d0 ? brokenOf(d0) : []; if (!d0 || !v0 || !bad.length) return 0;
    const lib = s.contentAssets ?? [], logo = logoFile(contentSettings(s).logo), dir = path.join(dirs.renders, dayId, `again-${Date.now()}`), made = new Map<PlatformId, Render>();
    for (const r of [...bad].sort((a, b) => Number(!!TWIN[a.platform]) - Number(!!TWIN[b.platform]))) { const w = TWIN[r.platform], t = w ? made.get(w) ?? v0.renders.find((x) => x.platform === w && x.file && !x.error) : undefined; made.set(r.platform, t ? { ...t, platform: r.platform, plan: { ...t.plan, platform: r.platform } } : await renderPlan(r.plan, lib, dir, { logo })); }
    const good = [...made.values()].filter((r) => r.file && !r.error), names = (rs: Render[]) => rs.map((r) => platformById(r.platform).name).join(", ");
    if (!good.length) { const why = [...made.values()][0]?.error ?? ""; transact((st) => { const d = st.contentDays!.find((x) => x.id === dayId)!; log(d, "Editor", `Tried again, still not made: ${names(bad)} (${why.slice(0, 200)})`); const v = d.versions.find((x) => x.id === v0.id); v?.renders.forEach((r) => { const m = made.get(r.platform); if (m?.error) r.error = m.error; }); }); return 0; }
    const renders = v0.renders.map((r) => made.get(r.platform) ?? r), next = await version(d0, v0.id, v0.variant, v0.round, renders, { logo, captions: new Map(), final: true }), sup = supervise([next], { library: load().contentAssets ?? [], params: d0.params, canRevise: false, keep: d0.footage?.ids ?? [] }); next.reviews.push(sup.review);
    transact((st) => {
      const d = st.contentDays!.find((x) => x.id === dayId)!, i = d.versions.findIndex((x) => x.id === v0.id); if (d.chosen !== v0.id || i < 0 || !["awaiting-owner", "approved", "done"].includes(d.status)) return;       // the owner asked for something else meanwhile
      d.versions[i] = { ...next, createdAt: v0.createdAt }; log(d, "Editor", `Made again: ${names(good)}${good.length < bad.length ? `. Still not made: ${names([...made.values()].filter((r) => r.error || !r.file))}` : ""}`);
      const p = st.proposals.find((x) => x.id === d.proposalId); if (p?.status === "pending" && p.detail) p.detail = p.detail.replace(/^\d+ file\(s\) ready/, `${renders.filter((r) => r.file).length} file(s) ready`);
      if (d.status === "awaiting-owner") { if (p?.status === "pending") standingOk(st, d, next); return; }
      if (d.auto) { const h = holds(next, langsOf(d)).held; for (const r of good) { if (h[r.platform]) (d.held ??= {})[r.platform] = h[r.platform]!; else if (d.held) delete d.held[r.platform]; } if (d.held && !Object.keys(d.held).length) delete d.held; }
      if (d.date === localDate(new Date(outlet.now()))) { for (const r of good) if (!d.published?.[r.platform] && !d.handed?.[r.platform]) delete d.packaged[r.platform]; if (d.status === "done" && d.platforms.some((x) => !d.packaged[x.platform] && !d.held?.[x.platform])) d.status = "approved"; }
    }); return good.length;
  } catch (e) { transact((s) => { const d = s.contentDays?.find((x) => x.id === dayId); if (d) log(d, "Editor", `Making it again did not work: ${(e as Error).message.slice(0, 200)}`); }); return 0; } finally { g.__contentJob = null; }
}

/** The library as the second post of a day should see it: what the first one shows counts as shown today, so the two posts look different. */
export function seenToday(s: Store, d: ContentDay): ContentAsset[] {
  const shown = new Set(daysOn(s, d.date).filter((x) => x.id !== d.id).flatMap((x) => x.versions.find((v) => v.id === x.chosen)?.renders.flatMap((r) => r.plan.slots.map((y) => y.assetId)) ?? []));
  return (s.contentAssets ?? []).map((a) => (shown.has(a.id) && a.kind !== "music" ? { ...a, used: [...a.used, { date: d.date, platform: d.platforms[0]?.platform ?? "ig-feed" }] } : a));
}
/** Autopilot: the owner's standing OK. What passes every required check is approved here; a post that fails one is held back alone; when all fail, the owner is asked. */
function standingOk(s: Store, d: ContentDay, final: Version) {
  if (!contentSettings(s).autopilot || d.test) return;
  const h = holds(final, langsOf(d)); d.held = Object.keys(h.held).length ? h.held : undefined;
  if (h.all) { log(d, "Supervisor", `Autopilot: not posted by itself, please look at it (${h.all})`); return; }
  decide(s, d.proposalId!, "approved", "Autopilot (your standing OK)", { system: true }); d.auto = true; sync(s, d);
  for (const [p, why] of Object.entries(h.held)) log(d, "Supervisor", `${platformById(p as PlatformId).name}: held back (${why})`);
}
/** He had said OK, then only the opening picture was changed because of his own rule: the OK counts on, unless a required check fails now. */
export function earlierYes(s: Store, d: ContentDay, final: Version) {
  if (!d.yes) return; delete d.yes; if (d.status !== "awaiting-owner") return; const h = holds(final, langsOf(d)), why = h.all ?? Object.values(h.held)[0];
  if (why) { log(d, "Supervisor", `Needs your OK once more: ${why}`); return; } decide(s, d.proposalId!, "approved", "owner (the OK from before)", { system: true }); sync(s, d);
}
/** The owner has just switched the autopilot on: what waits today and passes goes out too. */
export function applyAutopilot(s: Store, date = localDate()) { for (const d of daysOn(s, date)) { const v = d.versions.find((x) => x.id === d.chosen); if (d.status === "awaiting-owner" && v && s.proposals.find((p) => p.id === d.proposalId)?.status === "pending") standingOk(s, d, v); } }
/** The owner lets a held post go after all. */
export function release(s: Store, id: string, platform: PlatformId, actor = "owner") {
  const d = (s.contentDays ?? []).find((x) => x.id === id); if (!d?.held?.[platform]) throw new Error("This post is not held back");
  for (const r of d.versions.find((v) => v.id === d.chosen)?.renders ?? []) if (r.platform === platform && r.sound === "kept") r.sound = "ok";
  delete d.held[platform]; if (!Object.keys(d.held).length) delete d.held; if (d.status === "done") d.status = "approved"; d.auto = false;
  log(d, actor === "owner" ? "Owner" : actor, `${platformById(platform).name}: post it anyway`); audit(s, actor, "content.released", `${d.id} ${platform}`);
}

/** The owner asks for changes (from the Content page or Telegram). The waiting proposal is rejected; the feedback becomes edit settings where possible. */
export function requestChanges(s: Store, dayId: string, text: string, actor = "owner") {
  const d = (s.contentDays ?? []).find((x) => x.id === dayId); if (!d) throw new Error("No content for that day");
  if (!["awaiting-owner", "approved"].includes(d.status)) throw new Error("There is nothing waiting for your decision");
  const before = d.params, f = applyFeedback(d.params, text); d.params = f.params;
  if (f.params.words !== before.words) { const p = product(s, d); d.params.words = freshWords(s, d.date, d.line, d.angle, d.slot ?? 1, d.platforms.map((x) => x.platform), [...new Set([hookFor(d.angle, p, d.date, before.words ?? 0), ...(d.turned ?? [])])]) || undefined; (d.turned ??= []).push(hookFor(d.angle, p, d.date, before.words ?? 0)); }      // other words, but only words a picture stands behind
  d.feedback.push(text.slice(0, 500));
  // clip numbers ("tanpa klip 4", "pakai klip 2 untuk pembuka", "only clip 1 and 3") change the day's footage, not the standing taste
  const ft = footageChange(s, d, text, actor);
  if (ft.understood.length) { f.understood.push(...ft.understood); f.notUnderstood = false; } else if (ft.problems.length && f.notUnderstood) f.notUnderstood = false;
  if (ft.problems.length) log(d, "Asset manager", `Footage request: ${ft.problems.join("; ")}`);
  (f as typeof f & { problems?: string[] }).problems = ft.problems;
  // taste: what the owner asked for here stays for the next days (shown with /style on Telegram, cleared with /style reset)
  const cfg = contentSettings(s), style = learnTaste(cfg.style, before, { ...f.params, avoid: before.avoid }, text, f.understood.filter((u) => !ft.understood.includes(u)));
  if (style.notes.length !== (cfg.style?.notes.length ?? 0)) { s.settings.content = { ...cfg, style }; log(d, "Supervisor", `Remembered for the next days: ${f.understood.join(", ")}`); }
  const p = s.proposals.find((x) => x.id === d.proposalId); if (p?.status === "pending") decide(s, p.id, "rejected", actor, { reason: { code: "other", text: text.slice(0, 600) } });
  d.status = "changes"; delete d.held; delete d.auto; delete d.yes; delete d.rush; log(d, actor === "owner" ? "Owner" : actor, `Change request: ${text.slice(0, 200)}${f.understood.length ? ` (understood: ${f.understood.join(", ")})` : " (not turned into an edit; the editor tries a different cut)"}`);
  if (f.notUnderstood) d.params = { ...d.params, hookSkip: (d.params.hookSkip ?? 0) + 1 };
  return f as typeof f & { problems?: string[] };
}
/** Owner decision on the waiting version. Same governance as the Today page. */
export function decideDay(s: Store, dayId: string, decision: "approved" | "rejected" | "skip", actor = "owner") {
  const d = (s.contentDays ?? []).find((x) => x.id === dayId); if (!d) throw new Error("No content for that day");
  const p = s.proposals.find((x) => x.id === d.proposalId);
  if (decision === "skip") { if (["done", "skipped"].includes(d.status)) throw new Error("There is nothing left to stop"); if (p?.status === "pending") decide(s, p.id, "rejected", actor, { reason: { code: "timing", text: "skipped today" } }); d.status = "skipped"; log(d, "Owner", Object.keys(d.packaged).length ? "Stopped: the rest of this post does not go out" : "Skipped today"); return d; }
  if (!p || p.status !== "pending") throw new Error("There is no version waiting for your decision");
  decide(s, p.id, decision, actor); sync(s, d); return d;
}
/** Follows a decision made anywhere (Today page included). */
function sync(s: Store, d: ContentDay) {
  if (d.status !== "awaiting-owner") return;
  const p = s.proposals.find((x) => x.id === d.proposalId); if (!p || p.status === "pending") return;
  if (p.status === "approved") { d.status = "approved"; if (!d.auto && d.held) { const rs = d.versions.find((v) => v.id === d.chosen)?.renders ?? []; for (const q of Object.keys(d.held) as PlatformId[]) if (!rs.find((r) => r.platform === q)?.plan.repeat) delete d.held[q]; if (!Object.keys(d.held).length) delete d.held; }
    log(d, d.auto ? "Supervisor" : "Owner", d.auto ? "Approved by your standing OK (autopilot). It goes out at the posting times." : "Approved. It goes out at the posting times."); }
  else { d.status = "skipped"; log(d, "Owner", "Rejected without change request: nothing will be posted today"); }
}

export interface Words { lang: string; name: string; text: string; tags?: string[] /* TikTok: the hashtags to type by hand */ }
export const captionsFor = (s: Store, d: ContentDay, platform: PlatformId): Words[] => caps(s, d, platform);
const short = (l: string) => LANGS.find((x) => x.id === l)?.name.replace(/.*\((.*)\)/, "$1") ?? l;
/** The first one is what goes out: all languages in one text (for YouTube the title, then the text below the video). After it every language alone, to copy. */
const caps = (s: Store, d: ContentDay, platform: PlatformId): Words[] => {
  const p = product(s, d), pl = platformById(platform), yt = platform.startsWith("yt-"), langs = langsOf(d), all = postCaption(d, p, pl); if (!all) return [];
  return [{ lang: yt ? "title" : "all", name: yt ? "Title" : langs.length > 1 ? "All languages" : short(langs[0]), text: all, ...(platform === "tiktok" ? { tags: byHandTags(p, wordsOf(d, p)) } : {}) }, ...(yt && platform !== "yt-thumb" ? [{ lang: "description", name: "Description", text: belowVideo(s, d, platform) }] : []),
    ...(yt ? [] : [...new Set([...(langs.length > 1 ? langs : []), ...d.langs.filter((l) => !langs.includes(l))])].map((l) => ({ lang: l as string, name: LANGS.find((x) => x.id === l)?.name ?? l, text: dayCaption(d, p, l, pl) })))].filter((c) => c.text);
};
/** The text under a YouTube video. */
const belowVideo = (s: Store, d: ContentDay, platform: PlatformId) => { const p = product(s, d); return videoText(p, platformById(platform), wordsOf(d, p)); };
/** The owner writes the caption of one place himself. Empty: the team's text again. */
export function ownWords(s: Store, id: string, platform: PlatformId, text: string, actor = "owner") {
  const d = (s.contentDays ?? []).find((x) => x.id === id), pl = platformById(platform); if (!d?.platforms.some((p) => p.platform === platform) || !pl?.maxCaption) throw new Error("There is no caption here"); if (d.published?.[platform] && !d.published[platform]!.error) throw new Error("This post is out already. Change its text in the app.");
  const t = text.replace(/\r/g, "").trim(); if (t.length > pl.maxCaption) throw new Error(`${pl.name} takes ${pl.maxCaption} characters, this has ${t.length}`); if (t) (d.own ??= {})[platform] = t; else if (d.own) delete d.own[platform];
  log(d, actor === "owner" ? "Owner" : actor, `${pl.name}: ${t ? "own caption" : "the team's caption again"}`); audit(s, actor, "content.caption", `${d.id} ${platform}: ${t ? `${t.length} characters` : "back to the team's"}`);
}
/** Writes the ready-to-post package for one platform: the file and one caption file per language. */
function writePackage(s: Store, d: ContentDay, platform: PlatformId): string[] {
  const v = d.versions.find((x) => x.id === d.chosen), r = v?.renders.find((x) => x.platform === platform); if (!r?.file) return [];
  ensureDirs(); const dir = path.join(dirs.packages, `${d.date}${d.slot ? `-${d.slot}` : ""}`, platform); fs.mkdirSync(dir, { recursive: true });
  const ext = r.file.split(".").pop(), name = `KrakaCoal_${d.line}_${platform}_${d.date}.${ext}`, files = [path.join(dir, name)];
  fs.copyFileSync(mediaPath(r.file), files[0]);
  for (const c of caps(s, d, platform)) { const f = path.join(dir, `caption_${c.lang}.txt`); fs.writeFileSync(f, c.text + "\n"); files.push(f); }
  return files.map(rel);
}
/** The whole day as one ZIP (all platforms, all captions). */
export function dayZip(s: Store, d: ContentDay): Buffer {
  const v = d.versions.find((x) => x.id === d.chosen); const files: { name: string; data: Buffer }[] = [];
  for (const r of v?.renders ?? []) {
    if (!r.file) continue; const ext = r.file.split(".").pop(), pl = platformById(r.platform).name.replace(/[^\w]+/g, "_");
    files.push({ name: `${pl}/KrakaCoal_${d.line}_${r.platform}_${d.date}.${ext}`, data: fs.readFileSync(mediaPath(r.file)) });
    for (const c of caps(s, d, r.platform)) files.push({ name: `${pl}/caption_${c.lang}.txt`, data: Buffer.from(c.text + "\n") });
  }
  files.push({ name: "README.txt", data: Buffer.from(`KrakaCoal content for ${d.date}: ${d.title}\nPost each file on its platform with the caption in the same folder. Captions other than English went through the Linguist agent; its notes on the Content page say whether a language model checked the meaning or only its rules ran.\nPosting times: ${d.platforms.map((p) => `${platformById(p.platform).name} ${p.time}`).join(", ")}\n`) });
  return zip(files);
}

/** Files and captions of the posts the owner sends by hand, one folder each, named by time so they come in the right order. */
export function handZip(s: Store, list: HandPost[]): Buffer {
  const files: { name: string; data: Buffer }[] = [];
  for (const x of list) { const d = (s.contentDays ?? []).find((y) => y.id === x.dayId); if (!d || !fs.existsSync(mediaPath(x.file))) continue; const dir = `${x.date} ${x.time.replace(":", ".")} ${x.name.replace(/[^\w ]+/g, "").trim()}`; files.push({ name: `${dir}/KrakaCoal_${x.platform}_${x.date}_${x.slot}.${x.file.split(".").pop()}`, data: fs.readFileSync(mediaPath(x.file)) }); for (const c of caps(s, d, x.platform)) files.push({ name: `${dir}/caption ${c.name.replace(/[^\w ]+/g, "").trim() || c.lang}.txt`, data: Buffer.from(c.text + "\n") }); }
  return zip(files);
}
/** Posts of yesterday and today that did not go out and may be sent again: it is certain that they are not there. */
export const againOf = (d: ContentDay, now = outlet.now()): PlatformId[] => (["approved", "done"].includes(d.status) && d.date >= localDate(new Date(now - 86400000)) ? d.platforms.map((p) => p.platform).filter((p) => { const o = d.published?.[p], r = d.versions.find((v) => v.id === d.chosen)?.renders.find((x) => x.platform === p); return !!o?.error && !o.retry && !o.sending && !o.look && !d.handed?.[p] && !!r?.file && !r.error && !!outlet.connections()[NET[p]!] && !/not known whether|look there/i.test(o.error); }) : []);
/** The owner lets KCMAS try again what did not go out. Returns how many posts that are. */
export function sendAgain(s: Store, id: string, only?: PlatformId, actor = "owner"): number {
  const d = (s.contentDays ?? []).find((x) => x.id === id), list = d ? againOf(d).filter((p) => !only || p === only) : []; if (!d || !list.length) throw new Error("There is nothing here that KCMAS can send again");
  for (const p of list) { d.published![p] = { t: d.published![p]!.t, error: d.published![p]!.error, tries: 0, retry: true, queued: true }; log(d, actor === "owner" ? "Owner" : actor, `${platformById(p).name}: try again`); } return list.length;
}
/** The owner ticks a post he sent himself, or takes the tick back. */
export function markPosted(s: Store, id: string, platform: PlatformId, on: boolean, actor = "owner") {
  const d = (s.contentDays ?? []).find((x) => x.id === id); if (!d?.platforms.some((p) => p.platform === platform) || !["approved", "done"].includes(d.status)) throw new Error("This post is not ready yet");
  if (on) (d.handed ??= {})[platform] = new Date(outlet.now()).toISOString(); else if (d.handed) delete d.handed[platform]; log(d, actor === "owner" ? "Owner" : actor, `${platformById(platform).name}: ${on ? "posted by hand" : "not posted yet"}`);
}
/** When KCMAS uploads what is approved, if the computer stays open. */
export function plannedOut(s: Store, now = outlet.now()): Planned[] { const cfg = contentSettings(s), ready = outlet.connections(); return timetable(s, now, (p, d) => wayOut(p, { autoPost: cfg.autoPost, ready, test: d.test }) === "auto" && !!renderOf(d, p)?.file); }
/** After an OK: what goes out when. */
export const planWords = (s: Store, ids?: string[], now = outlet.now()) => whenOut(plannedOut(s, now).filter((x) => !ids || ids.includes(x.dayId)), now);
/** Everything the owner has to post himself, today and what is left from yesterday. */
export function handList(s: Store, now = new Date()): HandPost[] { const cfg = contentSettings(s), ready = outlet.connections(); return handPosts(s, localDate(now), localHHMM(now), (p, d) => wayOut(p, { autoPost: cfg.autoPost, ready, test: d.test })).map((x) => (x.why && againOf(s.contentDays!.find((d) => d.id === x.dayId)!, now.getTime()).includes(x.platform) ? { ...x, again: true } : x)); }

/** What approving the final edit will do, said plainly in the proposal: which platforms KCMAS posts itself and which come to the owner to post. */
export function autoText(s: Store, d: ContentDay): string {
  const cfg = contentSettings(s), ready = outlet.connections();
  const auto = !d.test ? d.platforms.map((p) => p.platform).filter((p) => cfg.autoPost?.includes(p) && canAuto(p) && ready[NET[p]!]) : [], hand = d.platforms.map((p) => p.platform).filter((p) => !auto.includes(p));
  return d.auto ? [auto.length ? `It goes out by itself at each time on: ${auto.map((p) => platformById(p).name).join(", ")}.` : "", hand.length ? `${auto.length ? "For the rest you" : "You"} get a ready-to-post package at each time.` : ""].filter(Boolean).join(" ")
    : [auto.length ? `Approving POSTS it by itself at each time on: ${auto.map((p) => platformById(p).name).join(", ")}.` : "", hand.length ? `${auto.length ? "For the rest, a" : "Approving makes a"} ready-to-post package at each time; you post it yourself.` : ""].filter(Boolean).join(" ");
}

/** Uploads one approved render. While nothing can have been published it tries again by itself, up to three times; after that the owner gets the
 *  ready-to-post package with the reason. */
async function postOne(p: { dayId: string; platform: PlatformId; file: string; caption: string; long?: string }) {
  const key = `${p.dayId}:${p.platform}`; (g.__sending ??= new Set()).add(key);
  try { isOut(p, await outlet.send(p)); }
  catch (e) { const x = e as { message: string; retry?: boolean; wait?: number; look?: string; offline?: boolean }; notOut(p, x.message.slice(0, 300), { again: !!x.retry, wait: x.wait, look: x.look, offline: x.offline }); }
  finally { g.__sending?.delete(key); }
}
/** It is there: written down with its link. */
function isOut(p: { dayId: string; platform: PlatformId }, posted: Posted) {
  const name = platformById(p.platform).name;
  const day = transact((s) => { const d = (s.contentDays ?? []).find((x) => x.id === p.dayId)!; (d.published ??= {})[p.platform] = { t: new Date(outlet.now()).toISOString(), id: posted.id, url: posted.url };
    log(d, "Asset manager", `${name}: posted${posted.url ? ` ${posted.url}` : ""}`); audit(s, "Content studio agent", "content.published", `${name} ${d.date}${posted.url ? ` ${posted.url}` : ""}`); emit(s, "content.packaged", "Content studio agent", { date: d.date, platform: p.platform, posted: true }); return structuredClone(d); });
  notify({ kind: "published", day, platform: p.platform, url: posted.url });
}
/** It is not there (or not known yet): tried again later, looked for first, or given to the owner. */
function notOut(p: { dayId: string; platform: PlatformId }, error: string, o: { again: boolean; wait?: number; look?: string; offline?: boolean }) {
  const name = platformById(p.platform).name;
  const r = transact((s) => { const d = (s.contentDays ?? []).find((x) => x.id === p.dayId)!, tries = (d.published?.[p.platform]?.tries ?? 0) + 1, base = { t: new Date(outlet.now()).toISOString(), error, tries }; d.published ??= {};
    // no connection: it does not count, and KCMAS goes on trying, today and the day after
    if (o.offline && d.date >= daysBack(localDate(new Date(outlet.now())))) { if (!d.log.some((l) => l.text.startsWith(`${name}: no connection`))) log(d, "Asset manager", `${name}: no connection (${error}); KCMAS keeps trying`); d.published[p.platform] = { t: base.t, error, tries: Math.max(1, tries - 1), retry: true, offline: true, wait: 10 }; return null; }
    if (o.look) { d.published[p.platform] = { ...base, retry: true, look: o.look }; log(d, "Asset manager", `${name}: an error came back (${error}); KCMAS looks in ${LOOK_MIN} minutes whether it is there`); return null; }
    if (o.again && tries < TRIES) { d.published[p.platform] = { ...base, retry: true, ...(o.wait ? { wait: o.wait } : {}) }; log(d, "Asset manager", `${name}: did not go out yet (${error}); KCMAS tries again in ${(o.wait ?? WAIT_MIN) * tries} minutes`); return null; }
    d.published[p.platform] = { ...base, looks: d.published[p.platform]?.looks ?? 0 }; return giveUp(s, d, p.platform, error); });
  if (r) handedOver(r, p.platform, error);
}
function giveUp(s: Store, d: ContentDay, platform: PlatformId, error: string) {
  const name = platformById(platform).name; log(d, "Asset manager", `${name}: could not post (${error}); package sent to post by hand`); audit(s, "Content studio agent", "content.publish_failed", `${name} ${d.date}: ${error}`);
  return { day: structuredClone(d), files: writePackage(s, d, platform), captions: caps(s, d, platform) };
}
function handedOver(r: ReturnType<typeof giveUp>, platform: PlatformId, error: string) { notify({ kind: "publish_failed", day: r.day, platform, error }); notify({ kind: "package", day: r.day, platform, files: r.files, captions: r.captions }); }

/** An error came back although the post may be there: look before anything is sent a second time. Found: done. Not there: sent again today, or given to
 *  the owner. No answer three times: the owner is asked to look himself. */
async function lookOne(p: { dayId: string; platform: PlatformId; container?: string; caption: string; since: number; known?: string[] }) {
  const key = `${p.dayId}:${p.platform}`; if (g.__looking?.has(key)) return; (g.__looking ??= new Set()).add(key);
  try {
    const seen = await outlet.look(p); if (typeof seen === "object") return isOut(p, seen);
    const r = transact((s) => { const d = (s.contentDays ?? []).find((x) => x.id === p.dayId)!, o = d.published?.[p.platform]; if (!o?.look) return null; const name = platformById(p.platform).name, looks = (o.looks ?? 0) + 1, t = new Date(outlet.now()).toISOString();
      if (seen === "not" && d.date >= daysBack(localDate(new Date(outlet.now()))) && (o.tries ?? 1) < TRIES) { d.published![p.platform] = { t: o.t, error: o.error, tries: o.tries, retry: true, wait: 1, looks }; log(d, "Asset manager", `${name}: it is not there; KCMAS sends it again`); return null; }
      if (seen === "unknown" && looks < 3) { d.published![p.platform] = { ...o, t, looks }; return null; }
      const error = seen === "not" ? o.error! : `${o.error} It is not known whether it arrived: look there before you post it by hand.`; d.published![p.platform] = { t: o.t, error, tries: o.tries, looks }; return { ...giveUp(s, d, p.platform, error), error }; });
    if (r) handedOver(r, p.platform, r.error);
  } finally { g.__looking?.delete(key); }
}
/** Meta said yes: is it there? Two times no, or a number that belongs to another post, and the post counts as not out: the owner sees it and may send it again. */
async function checkOne(p: { dayId: string; platform: PlatformId; id: string; url?: string }) {
  const key = `${p.dayId}:${p.platform}`; if (g.__checking?.has(key)) return; (g.__checking ??= new Set()).add(key);
  try {
    const twin = (load().contentDays ?? []).slice(0, 12).some((d) => Object.entries(d.published ?? {}).some(([q, o]) => o && !o.error && o.id === p.id && !(d.id === p.dayId && q === p.platform) && Date.parse(o.t) < Date.parse(load().contentDays?.find((x) => x.id === p.dayId)?.published?.[p.platform]?.t ?? "")));
    const r = twin ? "no" : await outlet.check(p);
    transact((s) => { const d = (s.contentDays ?? []).find((x) => x.id === p.dayId), o = d?.published?.[p.platform]; if (!d || !o || o.error || o.id !== p.id) return; const t = new Date(outlet.now()).toISOString(), n = (o.checks ?? 0) + 1, name = platformById(p.platform).name;
      if (r === "yes") { o.seen = "yes"; o.seenAt = t; return; }
      if (r === "no" && (twin || n >= 2)) { d.published![p.platform] = { t: o.t, error: `${name.split(" ")[0]} said it was posted, but it is not on the account`, tries: o.tries, looks: 0, seen: "no", seenAt: t }; log(d, "Asset manager", `${name}: it is not on the account, although ${name.split(" ")[0]} said yes`); return; }
      o.checks = n; });
  } finally { g.__checking?.delete(key); }
}
/** How often an upload is tried and the minutes between tries. The minutes between two posts are in late.ts: two at once in one place look like spam, and on one
 *  Instagram or Facebook account anything needs 15 minutes after the last thing, also a story after a reel: three in the same minute made Instagram stop one. */
const TRIES = 3, WAIT_MIN = 10, LOOK_MIN = 15, CHECK_MIN = 5;

/** Reads back reach and interactions of recent Instagram posts, a few at a time, for the topic analysis. Failures are kept so they are not retried for 3 days. */
async function readDue() {
  const cfg = metaConfig(); if (!cfg) return;
  for (const x of insightsDue(load()).slice(0, 10)) {
    let r: { reach?: number; interactions?: number; error?: string };
    try { r = await readInsights(cfg, x.id); } catch (e) { r = { error: (e as Error).message.slice(0, 200) }; }
    transact((s) => { const d = s.contentDays?.find((y) => y.id === x.dayId); if (d) { (d.insights ??= {})[x.platform] = { at: new Date().toISOString(), ...r };
      log(d, "Marketing", r.error ? `${platformById(x.platform).name}: could not read numbers (${r.error})` : `${platformById(x.platform).name}: reach ${r.reach ?? "?"}, interactions ${r.interactions ?? "?"}`); } });
  }
}

/** One scheduler pass. Makes the brief, starts editing, follows decisions, sends packages when their time comes. */
export async function contentTick(now = new Date()) {
  void hushTick(writePackage).catch(() => { /* next pass tries again */ }); void sightTick().catch(() => { /* next pass tries again */ });
  if (Date.now() - (g.__binAt ?? 0) > 3600000) { g.__binAt = Date.now(); if (binDue(load()).length) transact((s) => eraseAssets(s, binDue(s), "Asset manager")); const mb = Math.round(tidy(load(), localDate(now)) / 1048576); if (mb > 0) transact((s) => audit(s, "Asset manager", "content.tidied", `${mb} MB of old drafts and copies removed`)); }   // the bin empties itself after 30 days, old drafts go too
  const date = localDate(now), hhmm = localHHMM(now); let start: string | null = null; const out: Note[] = [], posts: { dayId: string; platform: PlatformId; file: string; caption: string; long?: string }[] = [], looks: Parameters<typeof lookOne>[0][] = [], checks: Parameters<typeof checkOne>[0][] = [], ready = outlet.connections(), ms = now.getTime();
  update((s) => {
    const before = JSON.stringify([s.contentDays, s.contentAssets?.map((a) => a.used.length)]);
    const cfg = contentSettings(s); if (!cfg.on) return { result: null, changed: false };
    if (hhmm >= cfg.briefTime) for (let n = 1; n <= cfg.perDay; n++) if (!dayFor(s, date, n)) { const d = ensureBrief(s, date, { slot: n }); if (!cfg.autopilot) out.push({ kind: "brief", day: d }); }
    for (const x of s.contentDays ?? []) {
      sync(s, x);
      const last = Date.parse(x.log.at(-1)?.t ?? x.createdAt), stale = x.status === "editing" && (!g.__contentJob || g.__contentJob.dayId !== x.id) && (last < Date.now() - process.uptime() * 1000 /* begun before this start of KCMAS: nobody works on it any more */ || Date.now() - last > 20 * 60000);
      if (stale) { x.status = x.versions.length ? "changes" : "brief"; log(x, "Editor", "Editing was interrupted (server restart); trying again"); }
      // an edit that broke off (often because the computer went to sleep in the middle) starts again by itself, twice, after a quarter of an hour
      if (x.status === "failed" && x.date === date && Date.now() - last > 15 * 60000 && x.log.filter((l) => l.text.startsWith("Failed: ")).length < 3) { x.status = x.versions.length ? "changes" : "brief"; log(x, "Supervisor", "Trying again"); }
      // sent off, then KCMAS was stopped: whether it arrived is not known, so it is never sent twice
      for (const [p, o] of Object.entries(x.published ?? {}) as [PlatformId, NonNullable<NonNullable<ContentDay["published"]>[PlatformId]>][]) if (o.sending && !g.__sending?.has(`${x.id}:${p}`)) { x.published![p] = { t: o.t, error: "KCMAS was stopped while sending it. Look there whether it arrived before you post it by hand." }; log(x, "Asset manager", `${platformById(p).name}: stopped while sending; not known whether it arrived`); }
    }
    // editing starts by itself after the edit time once the brief's footage is in the library; with too little footage it waits (the owner can still press Start)
    for (const d of daysOn(s, date)) {
      if (d.status === "brief") { const was = JSON.stringify(d.needs); d.needs = needsNow(s, d); if (JSON.stringify(d.needs) !== was) log(d, "Asset manager", `Footage now: ${d.needs.map((n) => `${n.shot} ${n.have}/${n.min}`).join(", ")}`); }
      if (!start && ((d.status === "brief" && hhmm >= cfg.editTime && d.needs.every((n) => n.have >= n.min)) || d.status === "changes")) start = d.id;
    }
    if (!start) start = inOrder(s.contentDays ?? []).find((x) => x.date === daysBack(date) && x.status === "changes")?.id ?? null;      // asked for yesterday, and the computer was closed
    // the last time something went out by itself, per place
    const lastOut = (p: PlatformId) => Math.max(0, ...(s.contentDays ?? []).slice(0, 12).map((x) => { const o = x.published?.[p]; return o && !o.error ? Date.parse(o.t) : 0; }));
    // the last time anything was sent to the same account
    const lastTry = (p: PlatformId, but: ContentDay) => (NET[p] !== "meta" ? 0 : Math.max(0, ...(s.contentDays ?? []).slice(0, 12).flatMap((x) => Object.entries(x.published ?? {}).filter(([q, o]) => o && !o.offline && q.slice(0, 3) === p.slice(0, 3) && !(x === but && q === p)).map(([, o]) => Date.parse(o!.t))))), crowded = (p: PlatformId, x: ContentDay) => ms - lastTry(p, x) < ACCOUNT_MIN * 60000;
    const go = (x: ContentDay, p: PlatformId, file: string) => { (x.published ??= {})[p] = { t: now.toISOString(), sending: true, tries: x.published?.[p]?.tries }; posts.push({ dayId: x.id, platform: p, file, caption: caps(s, x, p)[0]?.text ?? "", long: NET[p] === "youtube" ? belowVideo(s, x, p) : undefined }); };
    // the owner's rule: no picture opens two posts on one social media. A post that was made before it was used elsewhere is made again, once
    for (const x of [...inOrder(s.contentDays ?? []).filter((y) => y.date === daysBack(date) && y.status === "approved"), ...daysOn(s, date)]) {
      if (!["approved", "done", "awaiting-owner"].includes(x.status) || x.recuts || !x.chosen || (ms - (g.__covers?.get(`${x.id}:${x.chosen}`) ?? 0) >= 0 && ms - (g.__covers?.get(`${x.id}:${x.chosen}`) ?? 0) < 10 * 60000)) continue; const twice = repeats(s, x, date);
      if (!twice.length) { (g.__covers ??= new Map()).set(`${x.id}:${x.chosen}`, ms); continue; }
      const p = s.proposals.find((y) => y.id === x.proposalId); if (p?.status === "pending") decide(s, p.id, "rejected", "system (picture used before)", { system: true, reason: { code: "other", text: "Its opening picture was used before; it is made again with another one." } });
      if (x.status !== "awaiting-owner" && !x.auto) x.yes = true;      // he said OK to it: that counts for the new cut too
      x.recuts = 1; x.recheck = true; x.status = "changes"; delete x.held; delete x.auto; log(x, "Supervisor", `Made again with another opening picture, the old one was used there before: ${twice.map((q) => platformById(q).name).join(", ")}`);
    }
    for (const x of inOrder(s.contentDays ?? []).filter((y) => y.status === "approved" || (y.status === "done" && y.date >= localDate(new Date(ms - 86400000))))) {
      const render = (p: PlatformId) => x.versions.find((v) => v.id === x.chosen)?.renders.find((v) => v.platform === p), used = (p: PlatformId) => { for (const id of new Set(render(p)?.plan.slots.map((sl) => sl.assetId).filter(Boolean) as string[])) s.contentAssets?.find((a) => a.id === id)?.used.push({ date: x.date, platform: p }); };
      for (const p of x.platforms) {
        const r0 = render(p.platform), was = x.published?.[p.platform], name = platformById(p.platform).name;
        // from before KCMAS looked by itself: Instagram's "limit reached" may have come although the post is there
        if (ready.meta && was?.error && !was.retry && was.looks === undefined && !x.handed?.[p.platform] && p.platform.startsWith("ig-") && /request limit reached/i.test(was.error)) x.published![p.platform] = { ...was, t: new Date(Date.parse(was.t)).toISOString(), retry: true, look: "?", looks: 0 };
        const o = x.published?.[p.platform]; if (ownSound(r0) && !(o && !o.error)) continue;               // its sound is taken out first; the next pass goes on
        if (r0?.sound === "kept" && !o && !x.held?.[p.platform] && !x.packaged[p.platform]) { (x.held ??= {})[p.platform] = "sound is still in it and could not be taken out"; log(x, "Asset manager", `${name}: held back, sound is still in it`); }
        if (o?.look) { if (ready.meta && ms - Date.parse(o.t) >= LOOK_MIN * 60000) looks.push({ dayId: x.id, platform: p.platform, container: o.look === "?" ? undefined : o.look, caption: caps(s, x, p.platform)[0]?.text ?? "", since: Date.parse(o.t) - 60 * 60000, known: (s.contentDays ?? []).slice(0, 12).flatMap((y) => Object.values(y.published ?? {}).map((z) => (z && !z.error ? z.id : undefined)).filter((z): z is string => !!z)) }); continue; }
        // some minutes after a yes, KCMAS looks whether the post is really there
        if (o && !o.error && !o.sending && o.id && !o.seen && ready.meta && NET[p.platform] === "meta" && (o.checks ?? 0) < 4 && ms - Date.parse(o.t) >= CHECK_MIN * 60000 * ((o.checks ?? 0) + 1) && ms - Date.parse(o.t) < 20 * 3600000) checks.push({ dayId: x.id, platform: p.platform, id: o.id, url: o.url });
        // two days without a connection: it goes to the owner
        if (was?.retry && was.offline && x.date < daysBack(date)) { x.published![p.platform] = { t: was.t, error: was.error, tries: was.tries }; const r = giveUp(s, x, p.platform, was.error ?? "no connection"); out.push({ kind: "publish_failed", day: r.day, platform: p.platform, error: was.error ?? "" }); continue; }
        if (was?.retry && r0?.file && ready[NET[p.platform]!] && ms - Date.parse(was.t) >= (was.wait ?? WAIT_MIN) * 60000 * (was.tries ?? 1) && !crowded(p.platform, x)) { go(x, p.platform, r0.file); continue; }
        if (x.status !== "approved" || x.packaged[p.platform] || x.held?.[p.platform] || ms < dueAt(x, p.time)) continue;
        if (x.handed?.[p.platform]) { x.packaged[p.platform] = x.handed[p.platform]; used(p.platform); continue; }               // the owner has posted it himself meanwhile
        const auto = !!NET[p.platform] && !!cfg.autoPost?.includes(p.platform) && ready[NET[p.platform]!] && !!r0?.file && !x.test;
        if (!stillGoes(s, x, date)) { (x.held ??= {})[p.platform] = "KCMAS was not running at the posting time"; log(x, "Asset manager", `${name}: missed, KCMAS was not running at the posting time`); continue; }      // late posts go out today and the day after; older ones do not pour out
        if (auto && (ms - lastOut(p.platform) < apart(x, p.time, ms) || crowded(p.platform, x))) continue;               // two posts in one place at the same time look like spam: the second waits
        x.packaged[p.platform] = new Date().toISOString(); used(p.platform);
        if (auto) { log(x, "Asset manager", `${name}: posting it now`); go(x, p.platform, r0!.file); continue; }
        const files = writePackage(s, x, p.platform);
        log(x, "Asset manager", `${name}: package ready (${files.length} file(s))`); emit(s, "content.packaged", "Content studio agent", { date: x.date, platform: p.platform });
        out.push({ kind: "package", day: x, platform: p.platform, files, captions: caps(s, x, p.platform) });
      }
      if (x.status === "approved" && x.platforms.every((p) => x.packaged[p.platform] || x.held?.[p.platform])) { x.status = "done"; log(x, "Supervisor", x.held ? "Done; some posts are held back" : "All packages delivered"); }
    }
    return { result: null, changed: JSON.stringify([s.contentDays, s.contentAssets?.map((a) => a.used.length)]) !== before };
  });
  out.forEach(notify); stayAwake(!!g.__contentJob || posts.length > 0 || plannedOut(load(), ms).some((x) => x.late || x.at - ms < 20 * 60000));
  for (const p of posts) void postOne(p);
  for (const p of looks) void lookOne(p);
  for (const p of checks) void checkOne(p);
  if (metaConfig() && Date.now() - (g.__insightsAt ?? 0) > 6 * 3600000) { g.__insightsAt = Date.now(); void readDue(); }
  // the idea maker thinks right after the rules made the idea, well before the edit
  for (const d of daysOn(load(), date)) if (!d.idea && d.status === "brief" && d.id !== start && !(g.__thinking ??= new Set()).has(d.id) && g.__thinking.size < 1) { g.__thinking.add(d.id); void think(d.id, { remake: other }).catch(() => undefined).finally(() => g.__thinking?.delete(d.id)); }
  if (start && !g.__contentJob && !g.__thinking?.has(start)) void runEdit(start);
  // files that could not be made are tried once more by each start of KCMAS (an update may have repaired the cause)
  else if (!g.__contentJob) { const d = daysOn(load(), date).find((x) => brokenOf(x).length && !g.__remade?.has(x.id) && Date.now() - Date.parse(x.log.at(-1)?.t ?? x.createdAt) > 60000); if (d) { (g.__remade ??= new Set()).add(d.id); void remake(d.id); } }
  return { date, started: start };
}
export const KNOWN_PLATFORMS = PLATFORMS.map((p) => p.id);
void lineById;
