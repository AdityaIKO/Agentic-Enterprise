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
import { makeBrief, contentSettings, needsNow, dayFor, daysOn, dayNow } from "./plan";
import { planEdit, applyFeedback } from "./edit";
import { footageChange, flaggedPicks } from "./footage";
import { learnTaste, insightsDue } from "./learn";
import { renderPlan, logoFile } from "./render";
import { readInsights, sendOut, wayOut } from "./publish";
import { handPosts, type HandPost } from "./byhand";
import { connections } from "./social";
import { canAuto, NET, TWIN } from "./channels";
import { metaConfig } from "../meta/graph";
import { editorReview, assetReview, marketingReview, complianceReview, supervise, versionScore, boardLine, dayCaption, holds } from "./review";
import { linguistReview, brandReview, visualReview, lookAtAssets, lookAtFinal, type CaptionCache } from "./board";
import { dirs, mediaPath, rel, ensureDirs } from "./media";
import { zip } from "./zip";
import { tidy } from "./tidy";
import { binDue, eraseAssets } from "./library";
import type { ContentAsset, ContentDay, EditParams, Render, Review, Version } from "./types";

// ---------------------------------------------------------------- time (server local time; the app sets Jakarta time by default)
export const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const localHHMM = (d = new Date()) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

// ---------------------------------------------------------------- notifications (the Telegram bot subscribes; the app works without it)
type Note = { kind: "brief" | "ready" | "package" | "failed" | "changes" | "published" | "publish_failed" | "auto"; url?: string; error?: string; day: ContentDay; platform?: PlatformId; files?: string[]; captions?: { lang: string; name: string; text: string }[]; understood?: string[] };
const g = globalThis as unknown as { __contentListeners?: ((n: Note) => void)[]; __contentJob?: { dayId: string; since: number } | null; __insightsAt?: number; __binAt?: number; __sending?: Set<string> };
/** The way out, in one place so a test can stand in for the networks. */
export const outlet = { connections: () => connections(), send: sendOut, now: () => Date.now() };
export const onContent = (fn: (n: Note) => void) => { (g.__contentListeners ??= []).push(fn); };
const notify = (n: Note) => { for (const fn of g.__contentListeners ?? []) { try { fn(n); } catch { /* a listener must never break the pipeline */ } } };
export const jobRunning = () => g.__contentJob ?? null;

const log = (d: ContentDay, who: string, text: string) => d.log.push({ t: new Date().toISOString(), who, text });
export { dayFor, daysOn, dayNow };

/** Today's brief, made once (or again on request, before editing starts). */
export function ensureBrief(s: Store, date: string, o: { force?: boolean; line?: ContentDay["line"]; angle?: ContentDay["angle"]; slot?: number } = {}): ContentDay {
  const days = (s.contentDays ??= []), old = dayFor(s, date, o.slot);
  if (old && !o.force) return old;
  if (old && !["brief", "failed", "skipped"].includes(old.status)) throw new Error("Editing has started; ask for changes instead");
  const d = makeBrief(s, date, new Date().toISOString(), { line: o.line, angle: o.angle, slot: o.slot });
  if (old?.footage) d.footage = old.footage;                                   // the owner's footage stays with the day when the idea changes
  if (old) days.splice(days.indexOf(old), 1, d); else days.unshift(d);
  if (days.length > 240) days.length = 240;
  audit(s, "Marketing", "content.brief", `${d.date}: ${d.title}`); emit(s, "content.brief", "Content studio agent", { date: d.date, line: d.line, angle: d.angle });
  return d;
}

const product = (s: Store, d: ContentDay) => lineProduct(d.line, s.products);
function reviews(s: Store, d: ContentDay, rs: Render[], variant: "A" | "B") {
  const lib = s.contentAssets ?? [], p = product(s, d), cfg = contentSettings(s);
  return [editorReview(rs, variant, lib), assetReview(rs, variant, lib, d.date), marketingReview(rs, variant, d, p, cfg.lineLangs[d.line] ?? ["en"]), complianceReview(rs, variant, d, p, s.settings)];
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

/** Edits a day end to end. Safe to call when a job is running (returns false). */
export async function runEdit(dayId: string): Promise<boolean> {
  if (g.__contentJob) return false;
  g.__contentJob = { dayId, since: Date.now() };
  try {
    const start = transact((s) => { const d = (s.contentDays ?? []).find((x) => x.id === dayId); if (!d || !["brief", "changes", "failed"].includes(d.status)) return null; d.status = "editing"; log(d, "Editor", "Editing started"); return { round: d.versions.length ? Math.max(...d.versions.map((v) => v.round)) + 1 : 1 }; });
    if (!start) return false;
    let s = load(); const d0 = s.contentDays!.find((x) => x.id === dayId)!, prod = product(s, d0), lib = seenToday(s, d0);
    const vids = d0.platforms.map((p) => p.platform).filter((p) => platformById(p).kind === "video"), imgs = d0.platforms.map((p) => p.platform).filter((p) => platformById(p).kind === "image");
    const leads = [vids[0], imgs[0]].filter((x): x is PlatformId => !!x); if (!leads.length) throw new Error("No platforms chosen");
    let round = start.round; const base = path.join(dirs.renders, dayId);
    const logo = logoFile(contentSettings(s).logo);
    const cut = async (variant: "A" | "B", params: EditParams, platforms: PlatformId[], tag: string, cache: Render[] = []) => {
      const out: Render[] = [], made = new Map<PlatformId, Render>(cache.filter((r) => r.plan.variant === variant && r.file && !r.error).map((r) => [r.platform, r]));
      // twins (Instagram reel and Facebook reel) share one file, so the second one costs nothing
      for (const p of [...platforms].sort((a, b) => Number(!!TWIN[a]) - Number(!!TWIN[b]))) { const t = TWIN[p] ? made.get(TWIN[p]!) : undefined, r: Render = t ? { ...t, platform: p, plan: { ...t.plan, platform: p } } : await renderPlan(planEdit(d0, prod, p, variant, lib, params), lib, path.join(base, tag), { logo }); out.push(r); made.set(p, r); }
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
    const variant = pick.chosen.variant, rest = d0.platforms.map((p) => p.platform).filter((p) => !leads.includes(p)), order = (r: Render) => d0.platforms.findIndex((x) => x.platform === r.platform);
    let params = paramsOf.get(pick.chosen.id)!;
    const all = async (prm: EditParams, renders: Render[], tag: string) => [...renders, ...(rest.length ? await cut(variant, prm, rest, tag, renders) : [])].sort((a, b) => order(a) - order(b));
    let finals = await all(params, pick.chosen.renders, `r${round}-${variant}-all`);
    let final = await version(d0, `V${round}F`, variant, round, finals, { ...board, final: true }), sup = supervise([final], { library: libNow(), params, canRevise: revisions < MAX_REVISIONS, keep });
    if (sup.revise && !versionScore(final.reviews).pass) {                          // a platform-specific failure: one more full cut with the fix
      said.push(sup.notes[1]); params = { ...params, ...sup.revise }; round++;
      finals = (await cut(variant, params, d0.platforms.map((p) => p.platform), `r${round}-${variant}-all`)).sort((a, b) => order(a) - order(b));
      const again = await version(d0, `V${round}F`, variant, round, finals, { ...board, final: true });
      const better = versionScore(again.reviews).pass || again.score >= final.score;
      if (better) { tried.push(final); final = again; } else { tried.push(again); finals = final.renders; params = paramsOf.get(pick.chosen.id)!; said.push("The extra cut was not better; kept the earlier one."); }
      sup = supervise([final], { library: libNow(), params, canRevise: false, keep });
    }
    final.reviews.push(sup.review);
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
      emit(st, "content.ready", "Content studio agent", { date: d.date, proposalId: prop.id }); standingOk(st, d, final);
    });
    const done = load().contentDays!.find((x) => x.id === dayId)!; notify({ kind: done.status === "approved" ? "auto" : "ready", day: done });
    return true;
  } catch (e) {
    transact((s) => { const d = s.contentDays?.find((x) => x.id === dayId); if (d) { d.status = "failed"; log(d, "Editor", `Failed: ${(e as Error).message.slice(0, 300)}`); } audit(s, "Content studio agent", "content.failed", `${dayId}: ${(e as Error).message.slice(0, 200)}`); });
    const d = load().contentDays?.find((x) => x.id === dayId); if (d) notify({ kind: "failed", day: d });
    return false;
  } finally { g.__contentJob = null; }
}

/** The library as the second post of a day should see it: what the first one shows counts as shown today, so the two posts look different. */
export function seenToday(s: Store, d: ContentDay): ContentAsset[] {
  const shown = new Set(daysOn(s, d.date).filter((x) => x.id !== d.id).flatMap((x) => x.versions.find((v) => v.id === x.chosen)?.renders.flatMap((r) => r.plan.slots.map((y) => y.assetId)) ?? []));
  return (s.contentAssets ?? []).map((a) => (shown.has(a.id) && a.kind !== "music" ? { ...a, used: [...a.used, { date: d.date, platform: d.platforms[0]?.platform ?? "ig-feed" }] } : a));
}
/** Autopilot: the owner's standing OK. What passes every required check is approved here; a post that fails one is held back alone; when all fail, the owner is asked. */
function standingOk(s: Store, d: ContentDay, final: Version) {
  if (!contentSettings(s).autopilot || d.test) return;
  const h = holds(final, d.langs); d.held = Object.keys(h.held).length ? h.held : undefined;
  if (h.all) { log(d, "Supervisor", `Autopilot: not posted by itself, please look at it (${h.all})`); return; }
  decide(s, d.proposalId!, "approved", "Autopilot (your standing OK)", { system: true }); d.auto = true; sync(s, d);
  for (const [p, why] of Object.entries(h.held)) log(d, "Supervisor", `${platformById(p as PlatformId).name}: held back (${why})`);
}
/** The owner has just switched the autopilot on: what waits today and passes goes out too. */
export function applyAutopilot(s: Store, date = localDate()) { for (const d of daysOn(s, date)) { const v = d.versions.find((x) => x.id === d.chosen); if (d.status === "awaiting-owner" && v && s.proposals.find((p) => p.id === d.proposalId)?.status === "pending") standingOk(s, d, v); } }
/** The owner lets a held post go after all. */
export function release(s: Store, id: string, platform: PlatformId, actor = "owner") {
  const d = (s.contentDays ?? []).find((x) => x.id === id); if (!d?.held?.[platform]) throw new Error("This post is not held back");
  delete d.held[platform]; if (!Object.keys(d.held).length) delete d.held; if (d.status === "done") d.status = "approved"; d.auto = false;
  log(d, actor === "owner" ? "Owner" : actor, `${platformById(platform).name}: post it anyway`); audit(s, actor, "content.released", `${d.id} ${platform}`);
}

/** The owner asks for changes (from the Content page or Telegram). The waiting proposal is rejected; the feedback becomes edit settings where possible. */
export function requestChanges(s: Store, dayId: string, text: string, actor = "owner") {
  const d = (s.contentDays ?? []).find((x) => x.id === dayId); if (!d) throw new Error("No content for that day");
  if (!["awaiting-owner", "approved"].includes(d.status)) throw new Error("There is nothing waiting for your decision");
  const before = d.params, f = applyFeedback(d.params, text); d.params = f.params; d.feedback.push(text.slice(0, 500));
  // clip numbers ("tanpa klip 4", "pakai klip 2 untuk pembuka", "only clip 1 and 3") change the day's footage, not the standing taste
  const ft = footageChange(s, d, text, actor);
  if (ft.understood.length) { f.understood.push(...ft.understood); f.notUnderstood = false; } else if (ft.problems.length && f.notUnderstood) f.notUnderstood = false;
  if (ft.problems.length) log(d, "Asset manager", `Footage request: ${ft.problems.join("; ")}`);
  (f as typeof f & { problems?: string[] }).problems = ft.problems;
  // taste: what the owner asked for here stays for the next days (shown with /style on Telegram, cleared with /style reset)
  const cfg = contentSettings(s), style = learnTaste(cfg.style, before, { ...f.params, avoid: before.avoid }, text, f.understood.filter((u) => !ft.understood.includes(u)));
  if (style.notes.length !== (cfg.style?.notes.length ?? 0)) { s.settings.content = { ...cfg, style }; log(d, "Supervisor", `Remembered for the next days: ${f.understood.join(", ")}`); }
  const p = s.proposals.find((x) => x.id === d.proposalId); if (p?.status === "pending") decide(s, p.id, "rejected", actor, { reason: { code: "other", text: text.slice(0, 600) } });
  d.status = "changes"; delete d.held; delete d.auto; log(d, actor === "owner" ? "Owner" : actor, `Change request: ${text.slice(0, 200)}${f.understood.length ? ` (understood: ${f.understood.join(", ")})` : " (not turned into an edit; the editor tries a different cut)"}`);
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
  if (p.status === "approved") { d.status = "approved"; log(d, d.auto ? "Supervisor" : "Owner", d.auto ? "Approved by your standing OK (autopilot). It goes out at the posting times." : "Approved. It goes out at the posting times."); }
  else { d.status = "skipped"; log(d, "Owner", "Rejected without change request: nothing will be posted today"); }
}

export const captionsFor = (s: Store, d: ContentDay, platform: PlatformId) => caps(s, d, platform);
const caps = (s: Store, d: ContentDay, platform: PlatformId) => d.langs.map((l) => ({ lang: l as string, name: LANGS.find((x) => x.id === l)?.name ?? l, text: dayCaption(d, product(s, d), l, platformById(platform)) })).filter((c) => c.text);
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
/** The owner ticks a post he sent himself, or takes the tick back. */
export function markPosted(s: Store, id: string, platform: PlatformId, on: boolean, actor = "owner") {
  const d = (s.contentDays ?? []).find((x) => x.id === id); if (!d?.platforms.some((p) => p.platform === platform) || !["approved", "done"].includes(d.status)) throw new Error("This post is not ready yet");
  if (on) (d.handed ??= {})[platform] = new Date(outlet.now()).toISOString(); else if (d.handed) delete d.handed[platform]; log(d, actor === "owner" ? "Owner" : actor, `${platformById(platform).name}: ${on ? "posted by hand" : "not posted yet"}`);
}
/** Everything the owner has to post himself, today and what is left from yesterday. */
export function handList(s: Store, now = new Date()): HandPost[] { const cfg = contentSettings(s), ready = outlet.connections(); return handPosts(s, localDate(now), localHHMM(now), (p, d) => wayOut(p, { autoPost: cfg.autoPost, ready, test: d.test })); }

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
  const name = platformById(p.platform).name, key = `${p.dayId}:${p.platform}`; (g.__sending ??= new Set()).add(key);
  try {
    const posted = await outlet.send(p);
    const day = transact((s) => { const d = (s.contentDays ?? []).find((x) => x.id === p.dayId)!; (d.published ??= {})[p.platform] = { t: new Date(outlet.now()).toISOString(), id: posted.id, url: posted.url };
      log(d, "Asset manager", `${name}: posted${posted.url ? ` ${posted.url}` : ""}`); audit(s, "Content studio agent", "content.published", `${name} ${d.date}${posted.url ? ` ${posted.url}` : ""}`); emit(s, "content.packaged", "Content studio agent", { date: d.date, platform: p.platform, posted: true }); return structuredClone(d); });
    notify({ kind: "published", day, platform: p.platform, url: posted.url });
  } catch (e) {
    const error = (e as Error).message.slice(0, 300);
    const r = transact((s) => { const d = (s.contentDays ?? []).find((x) => x.id === p.dayId)!, tries = (d.published?.[p.platform]?.tries ?? 0) + 1, again = !!(e as { retry?: boolean }).retry && tries < TRIES; (d.published ??= {})[p.platform] = { t: new Date(outlet.now()).toISOString(), error, tries, ...(again ? { retry: true } : {}) };
      if (again) { log(d, "Asset manager", `${name}: did not go out yet (${error}); KCMAS tries again in ${WAIT_MIN * tries} minutes`); return null; }
      log(d, "Asset manager", `${name}: could not post (${error}); package sent to post by hand`); audit(s, "Content studio agent", "content.publish_failed", `${name} ${d.date}: ${error}`);
      return { day: structuredClone(d), files: writePackage(s, d, p.platform), captions: caps(s, d, p.platform) }; });
    if (r) { notify({ kind: "publish_failed", day: r.day, platform: p.platform, error }); notify({ kind: "package", day: r.day, platform: p.platform, files: r.files, captions: r.captions }); }
  } finally { g.__sending?.delete(key); }
}
/** How often an upload is tried, the minutes between tries, and the minutes between two posts in one place (two at once look like spam). */
const TRIES = 3, WAIT_MIN = 10, APART_MIN = 90;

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
  if (Date.now() - (g.__binAt ?? 0) > 3600000) { g.__binAt = Date.now(); if (binDue(load()).length) transact((s) => eraseAssets(s, binDue(s), "Asset manager")); const mb = Math.round(tidy(load(), localDate(now)) / 1048576); if (mb > 0) transact((s) => audit(s, "Asset manager", "content.tidied", `${mb} MB of old drafts and copies removed`)); }   // the bin empties itself after 30 days, old drafts go too
  const date = localDate(now), hhmm = localHHMM(now); let start: string | null = null; const out: Note[] = [], posts: { dayId: string; platform: PlatformId; file: string; caption: string; long?: string }[] = [], ready = outlet.connections(), ms = now.getTime();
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
    // the last time something went out by itself, per place
    const lastOut = (p: PlatformId) => Math.max(0, ...(s.contentDays ?? []).slice(0, 12).map((x) => { const o = x.published?.[p]; return o && !o.error ? Date.parse(o.t) : 0; }));
    const go = (x: ContentDay, p: PlatformId, file: string) => { (x.published ??= {})[p] = { t: now.toISOString(), sending: true, tries: x.published?.[p]?.tries }; posts.push({ dayId: x.id, platform: p, file, caption: caps(s, x, p)[0]?.text ?? "", long: NET[p] === "youtube" ? caps(s, x, "ig-reel")[0]?.text : undefined }); };
    for (const x of (s.contentDays ?? []).filter((y) => y.status === "approved" || (y.status === "done" && y.date >= localDate(new Date(ms - 86400000))))) {
      const render = (p: PlatformId) => x.versions.find((v) => v.id === x.chosen)?.renders.find((v) => v.platform === p), used = (p: PlatformId) => { for (const id of new Set(render(p)?.plan.slots.map((sl) => sl.assetId).filter(Boolean) as string[])) s.contentAssets?.find((a) => a.id === id)?.used.push({ date: x.date, platform: p }); };
      for (const p of x.platforms) {
        const r0 = render(p.platform), was = x.published?.[p.platform], name = platformById(p.platform).name;
        if (was?.retry && r0?.file && ready[NET[p.platform]!] && ms - Date.parse(was.t) >= WAIT_MIN * 60000 * (was.tries ?? 1)) { go(x, p.platform, r0.file); continue; }
        if (x.status !== "approved" || x.packaged[p.platform] || x.held?.[p.platform] || (x.date === date && hhmm < p.time)) continue;
        const auto = !!NET[p.platform] && !!cfg.autoPost?.includes(p.platform) && ready[NET[p.platform]!] && !!r0?.file && !x.test;
        if (x.auto && x.date < date) { (x.held ??= {})[p.platform] = "KCMAS was not running at the posting time"; log(x, "Asset manager", `${name}: missed, KCMAS was not running at the posting time`); continue; }      // yesterday's posts do not pour out this morning
        if (auto && ms - lastOut(p.platform) < APART_MIN * 60000) continue;               // two posts in one place at the same time look like spam: the second waits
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
  out.forEach(notify);
  for (const p of posts) void postOne(p);
  if (metaConfig() && Date.now() - (g.__insightsAt ?? 0) > 6 * 3600000) { g.__insightsAt = Date.now(); void readDue(); }
  if (start && !g.__contentJob) void runEdit(start);
  return { date, started: start };
}
export const KNOWN_PLATFORMS = PLATFORMS.map((p) => p.id);
void lineById;
