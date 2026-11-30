/** The daily content pipeline: brief, edit (two versions), team review, one revision, final renders for every platform, a proposal for the owner,
 *  and ready-to-post packages at each posting time. Nothing is posted by the app: the owner approves (Today, the Content page or Telegram) and posts.
 *  Long renders run in this server process, one at a time; every state change goes through transact(). */
import fs from "node:fs";
import path from "node:path";
import type { Store } from "../types";
import { transact, update, load, propose, audit } from "../store";
import { decide } from "../governance";
import { emit } from "../agents/bus";
import { PLATFORMS, platformById, caption, LANGS, type PlatformId } from "../agents/content";
import { lineProduct, lineById } from "./lines";
import { makeBrief, contentSettings, needsNow } from "./plan";
import { planEdit, applyFeedback } from "./edit";
import { renderPlan, logoFile } from "./render";
import { publishTo, isMetaPlatform } from "./publish";
import { shareUrl } from "./share";
import { metaConfig } from "../meta/graph";
import { editorReview, assetReview, marketingReview, complianceReview, supervise, versionScore } from "./review";
import { dirs, mediaPath, rel, ensureDirs } from "./media";
import { zip } from "./zip";
import type { ContentDay, EditParams, Render, Version } from "./types";

// ---------------------------------------------------------------- time (server local time; the app sets Jakarta time by default)
export const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const localHHMM = (d = new Date()) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

// ---------------------------------------------------------------- notifications (the Telegram bot subscribes; the app works without it)
type Note = { kind: "brief" | "ready" | "package" | "failed" | "changes" | "published" | "publish_failed"; url?: string; error?: string; day: ContentDay; platform?: PlatformId; files?: string[]; captions?: { lang: string; name: string; text: string }[]; understood?: string[] };
const g = globalThis as unknown as { __contentListeners?: ((n: Note) => void)[]; __contentJob?: { dayId: string; since: number } | null };
export const onContent = (fn: (n: Note) => void) => { (g.__contentListeners ??= []).push(fn); };
const notify = (n: Note) => { for (const fn of g.__contentListeners ?? []) { try { fn(n); } catch { /* a listener must never break the pipeline */ } } };
export const jobRunning = () => g.__contentJob ?? null;

const log = (d: ContentDay, who: string, text: string) => d.log.push({ t: new Date().toISOString(), who, text });
export const dayFor = (s: Store, date: string) => (s.contentDays ?? []).find((d) => d.date === date);

/** Today's brief, made once (or again on request, before editing starts). */
export function ensureBrief(s: Store, date: string, o: { force?: boolean; line?: ContentDay["line"]; angle?: ContentDay["angle"] } = {}): ContentDay {
  const days = (s.contentDays ??= []), old = dayFor(s, date);
  if (old && !o.force) return old;
  if (old && !["brief", "failed", "skipped"].includes(old.status)) throw new Error("Editing has started; ask for changes instead");
  const d = makeBrief(s, date, new Date().toISOString(), { line: o.line, angle: o.angle });
  if (old) days.splice(days.indexOf(old), 1, d); else days.unshift(d);
  if (days.length > 120) days.length = 120;
  audit(s, "Marketing", "content.brief", `${d.date}: ${d.title}`); emit(s, "content.brief", "Content studio agent", { date: d.date, line: d.line, angle: d.angle });
  return d;
}

const product = (s: Store, d: ContentDay) => lineProduct(d.line, s.products);
function reviews(s: Store, d: ContentDay, rs: Render[], variant: "A" | "B") {
  const lib = s.contentAssets ?? [], p = product(s, d), cfg = contentSettings(s);
  return [editorReview(rs, variant, lib), assetReview(rs, variant, lib, d.date), marketingReview(rs, variant, d, p, cfg.lineLangs[d.line] ?? ["en"]), complianceReview(rs, variant, d, p, s.settings)];
}
function version(s: Store, d: ContentDay, id: string, variant: "A" | "B", round: number, rs: Render[]): Version {
  const rv = reviews(s, d, rs, variant); return { id, variant, round, renders: rs, reviews: rv, score: versionScore(rv).score, createdAt: new Date().toISOString() };
}

/** Edits a day end to end. Safe to call when a job is running (returns false). */
export async function runEdit(dayId: string): Promise<boolean> {
  if (g.__contentJob) return false;
  g.__contentJob = { dayId, since: Date.now() };
  try {
    const start = transact((s) => { const d = (s.contentDays ?? []).find((x) => x.id === dayId); if (!d || !["brief", "changes", "failed"].includes(d.status)) return null; d.status = "editing"; log(d, "Editor", "Editing started"); return { round: d.versions.length ? Math.max(...d.versions.map((v) => v.round)) + 1 : 1 }; });
    if (!start) return false;
    let s = load(); const d0 = s.contentDays!.find((x) => x.id === dayId)!, lib = s.contentAssets ?? [], prod = product(s, d0);
    const vids = d0.platforms.map((p) => p.platform).filter((p) => platformById(p).kind === "video"), imgs = d0.platforms.map((p) => p.platform).filter((p) => platformById(p).kind === "image");
    const leads = [vids[0], imgs[0]].filter((x): x is PlatformId => !!x); if (!leads.length) throw new Error("No platforms chosen");
    let round = start.round; const base = path.join(dirs.renders, dayId);
    const logo = logoFile(contentSettings(s).logo);
    const cut = async (variant: "A" | "B", params: EditParams, platforms: PlatformId[], tag: string) => {
      const out: Render[] = []; for (const p of platforms) out.push(await renderPlan(planEdit(d0, prod, p, variant, lib, params), lib, path.join(base, tag), { logo })); return out;
    };
    // round 1 (or a change round): two versions of the lead video and picture
    const first = round === 1 ? (["A", "B"] as const) : (["A"] as const), tried: Version[] = [];
    for (const v of first) tried.push(version(s, d0, `V${round}${v}`, v, round, await cut(v, d0.params, leads, `r${round}-${v}`)));
    let pick = supervise(tried, round === 1 ? 1 : 2, lib), params: EditParams = { ...d0.params };
    if (pick.revise) {                                                                 // one revision of the chosen version
      params = { ...params, ...pick.revise }; round++;
      const again = version(s, d0, `V${round}${pick.chosen.variant}`, pick.chosen.variant, round, await cut(pick.chosen.variant, params, leads, `r${round}-${pick.chosen.variant}`));
      tried.push(again); pick = supervise([pick.chosen, again], 2, lib);
    }
    // the chosen cut, delivered for every platform
    const variant = pick.chosen.variant, rest = d0.platforms.map((p) => p.platform).filter((p) => !leads.includes(p));
    const finals = [...pick.chosen.renders, ...(rest.length ? await cut(variant, params, rest, `r${round}-${variant}-all`) : [])].sort((a, b) => d0.platforms.findIndex((x) => x.platform === a.platform) - d0.platforms.findIndex((x) => x.platform === b.platform));
    s = load(); const final = version(s, d0, `V${round}F`, variant, round, finals), sup = supervise([final], 2, lib);
    final.reviews.push(sup.review);
    transact((st) => {
      const d = st.contentDays!.find((x) => x.id === dayId)!; d.versions.push(...tried, final); d.chosen = final.id; d.params = params;
      tried.forEach((v) => log(d, "Editor", `Version ${v.id}: score ${v.score}`)); pick.notes.slice(0, -1).forEach((n) => log(d, "Supervisor", n)); sup.notes.slice(1).forEach((n) => log(d, "Supervisor", `Final check, all ${finals.length} platforms: ${n[0].toLowerCase()}${n.slice(1)}`));
      const pass = versionScore(final.reviews).pass, files = finals.filter((r) => r.file).length;
      const prop = propose(st, { agent: "Content studio agent", level: 2, title: `Post today's content: ${d.title} (${d.platforms.length} platforms)`,
        summary: `${pass ? "All required checks pass." : "Some required checks FAIL, see the notes."} ${pick.notes[0]} Captions in ${d.langs.join(", ")}. Posting times: ${d.platforms.map((p) => `${platformById(p.platform).name} ${p.time}`).join(", ")}. ${d.test ? "Made from TEST footage." : ""}`.trim(),
        detail: `${files} file(s) ready. ${autoText(st, d)} Content page: /content`, action: { type: "publish_content", data: { dayId: d.id, versionId: final.id } } });
      d.proposalId = prop.id; d.status = "awaiting-owner"; log(d, "Supervisor", `Sent to the owner for approval (${prop.id})`);
      emit(st, "content.ready", "Content studio agent", { date: d.date, proposalId: prop.id });
    });
    notify({ kind: "ready", day: load().contentDays!.find((x) => x.id === dayId)! });
    return true;
  } catch (e) {
    transact((s) => { const d = s.contentDays?.find((x) => x.id === dayId); if (d) { d.status = "failed"; log(d, "Editor", `Failed: ${(e as Error).message.slice(0, 300)}`); } audit(s, "Content studio agent", "content.failed", `${dayId}: ${(e as Error).message.slice(0, 200)}`); });
    const d = load().contentDays?.find((x) => x.id === dayId); if (d) notify({ kind: "failed", day: d });
    return false;
  } finally { g.__contentJob = null; }
}

/** The owner asks for changes (from the Content page or Telegram). The waiting proposal is rejected; the feedback becomes edit settings where possible. */
export function requestChanges(s: Store, dayId: string, text: string, actor = "owner") {
  const d = (s.contentDays ?? []).find((x) => x.id === dayId); if (!d) throw new Error("No content for that day");
  if (!["awaiting-owner", "approved"].includes(d.status)) throw new Error("There is nothing waiting for your decision");
  const f = applyFeedback(d.params, text); d.params = f.params; d.feedback.push(text.slice(0, 500));
  const p = s.proposals.find((x) => x.id === d.proposalId); if (p?.status === "pending") decide(s, p.id, "rejected", actor, { reason: { code: "other", text: text.slice(0, 600) } });
  d.status = "changes"; log(d, actor === "owner" ? "Owner" : actor, `Change request: ${text.slice(0, 200)}${f.understood.length ? ` (understood: ${f.understood.join(", ")})` : " (not turned into an edit; the editor tries a different cut)"}`);
  if (f.notUnderstood) d.params = { ...d.params, hookSkip: (d.params.hookSkip ?? 0) + 1 };
  return f;
}
/** Owner decision on the waiting version. Same governance as the Today page. */
export function decideDay(s: Store, dayId: string, decision: "approved" | "rejected" | "skip", actor = "owner") {
  const d = (s.contentDays ?? []).find((x) => x.id === dayId); if (!d) throw new Error("No content for that day");
  const p = s.proposals.find((x) => x.id === d.proposalId);
  if (decision === "skip") { if (p?.status === "pending") decide(s, p.id, "rejected", actor, { reason: { code: "timing", text: "skipped today" } }); d.status = "skipped"; log(d, "Owner", "Skipped today"); return d; }
  if (!p || p.status !== "pending") throw new Error("There is no version waiting for your decision");
  decide(s, p.id, decision, actor); sync(s, d); return d;
}
/** Follows a decision made anywhere (Today page included). */
function sync(s: Store, d: ContentDay) {
  if (d.status !== "awaiting-owner") return;
  const p = s.proposals.find((x) => x.id === d.proposalId); if (!p || p.status === "pending") return;
  if (p.status === "approved") { d.status = "approved"; log(d, "Owner", "Approved. Packages go out at the posting times."); }
  else { d.status = "skipped"; log(d, "Owner", "Rejected without change request: nothing will be posted today"); }
}

const caps = (s: Store, d: ContentDay, platform: PlatformId) => d.langs.map((l) => ({ lang: l as string, name: LANGS.find((x) => x.id === l)?.name ?? l, text: caption(product(s, d), l, platformById(platform)) })).filter((c) => c.text);
/** Writes the ready-to-post package for one platform: the file and one caption file per language. */
function writePackage(s: Store, d: ContentDay, platform: PlatformId): string[] {
  const v = d.versions.find((x) => x.id === d.chosen), r = v?.renders.find((x) => x.platform === platform); if (!r?.file) return [];
  ensureDirs(); const dir = path.join(dirs.packages, d.date, platform); fs.mkdirSync(dir, { recursive: true });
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
  files.push({ name: "README.txt", data: Buffer.from(`KrakaCoal content for ${d.date}: ${d.title}\nPost each file on its platform with the caption in the same folder. Captions other than English are drafts: have a native speaker check them.\nPosting times: ${d.platforms.map((p) => `${platformById(p.platform).name} ${p.time}`).join(", ")}\n`) });
  return zip(files);
}

/** What approving the final edit will do, said plainly in the proposal: which platforms KCMAS posts itself and which come to the owner to post. */
export function autoText(s: Store, d: ContentDay): string {
  const cfg = contentSettings(s), ready = !!metaConfig() && !!process.env.PUBLIC_BASE_URL;
  const auto = ready && !d.test ? d.platforms.map((p) => p.platform).filter((p) => cfg.autoPost?.includes(p) && isMetaPlatform(p)) : [], hand = d.platforms.map((p) => p.platform).filter((p) => !auto.includes(p));
  return [auto.length ? `Approving POSTS it by itself at each time on: ${auto.map((p) => platformById(p).name).join(", ")}.` : "", hand.length ? `${auto.length ? "For the rest, a" : "Approving makes a"} ready-to-post package at each time; you post it yourself.` : ""].filter(Boolean).join(" ");
}

/** Posts one approved render to Facebook or Instagram. If Meta refuses, the owner gets the ready-to-post package instead, with Meta's reason. */
async function postOne(p: { dayId: string; platform: PlatformId; file: string; caption: string }) {
  const name = platformById(p.platform).name;
  try {
    const posted = await publishTo(metaConfig()!, p.platform, shareUrl(p.file), p.caption);
    const day = transact((s) => { const d = (s.contentDays ?? []).find((x) => x.id === p.dayId)!; (d.published ??= {})[p.platform] = { t: new Date().toISOString(), id: posted.id, url: posted.url };
      log(d, "Asset manager", `${name}: posted${posted.url ? ` ${posted.url}` : ""}`); audit(s, "Content studio agent", "content.published", `${name} ${d.date}${posted.url ? ` ${posted.url}` : ""}`); emit(s, "content.packaged", "Content studio agent", { date: d.date, platform: p.platform, posted: true }); return structuredClone(d); });
    notify({ kind: "published", day, platform: p.platform, url: posted.url });
  } catch (e) {
    const error = (e as Error).message.slice(0, 300);
    const r = transact((s) => { const d = (s.contentDays ?? []).find((x) => x.id === p.dayId)!; (d.published ??= {})[p.platform] = { t: new Date().toISOString(), error };
      log(d, "Asset manager", `${name}: could not post (${error}); package sent to post by hand`); audit(s, "Content studio agent", "content.publish_failed", `${name} ${d.date}: ${error}`);
      return { day: structuredClone(d), files: writePackage(s, d, p.platform), captions: caps(s, d, p.platform) }; });
    notify({ kind: "publish_failed", day: r.day, platform: p.platform, error }); notify({ kind: "package", day: r.day, platform: p.platform, files: r.files, captions: r.captions });
  }
}

/** One scheduler pass. Makes the brief, starts editing, follows decisions, sends packages when their time comes. */
export async function contentTick(now = new Date()) {
  const date = localDate(now), hhmm = localHHMM(now); let start: string | null = null; const out: Note[] = [], posts: { dayId: string; platform: PlatformId; file: string; caption: string }[] = [];
  update((s) => {
    const before = JSON.stringify([s.contentDays, s.contentAssets?.map((a) => a.used.length)]);
    const cfg = contentSettings(s); if (!cfg.on) return { result: null, changed: false };
    let d = dayFor(s, date);
    if (!d && hhmm >= cfg.briefTime) { d = ensureBrief(s, date); out.push({ kind: "brief", day: d }); }
    for (const x of s.contentDays ?? []) {
      sync(s, x);
      const stale = x.status === "editing" && (!g.__contentJob || g.__contentJob.dayId !== x.id) && Date.now() - Date.parse(x.log.at(-1)?.t ?? x.createdAt) > 20 * 60000;
      if (stale) { x.status = x.versions.length ? "changes" : "brief"; log(x, "Editor", "Editing was interrupted (server restart); trying again"); }
    }
    // editing starts by itself after the edit time once the brief's footage is in the library; with too little footage it waits (the owner can still press Start)
    if (d?.status === "brief") { const was = JSON.stringify(d.needs); d.needs = needsNow(s, d); if (JSON.stringify(d.needs) !== was) log(d, "Asset manager", `Footage now: ${d.needs.map((n) => `${n.shot} ${n.have}/${n.min}`).join(", ")}`); }
    if (d && ((d.status === "brief" && hhmm >= cfg.editTime && d.needs.every((n) => n.have >= n.min)) || d.status === "changes")) start = d.id;
    for (const x of (s.contentDays ?? []).filter((y) => y.status === "approved")) {
      for (const p of x.platforms) {
        if (x.packaged[p.platform] || (x.date === date && hhmm < p.time)) continue;
        const r0 = x.versions.find((v) => v.id === x.chosen)?.renders.find((v) => v.platform === p.platform);
        if (cfg.autoPost?.includes(p.platform) && isMetaPlatform(p.platform) && metaConfig() && process.env.PUBLIC_BASE_URL && r0?.file && !x.test) {
          x.packaged[p.platform] = new Date().toISOString(); log(x, "Asset manager", `${platformById(p.platform).name}: posting it now`);
          for (const id of new Set(r0.plan.slots.map((sl) => sl.assetId).filter(Boolean) as string[])) s.contentAssets?.find((a) => a.id === id)?.used.push({ date: x.date, platform: p.platform });
          posts.push({ dayId: x.id, platform: p.platform, file: r0.file, caption: caps(s, x, p.platform)[0]?.text ?? "" }); continue;
        }
        const files = writePackage(s, x, p.platform); x.packaged[p.platform] = new Date().toISOString();
        const r = x.versions.find((v) => v.id === x.chosen)?.renders.find((v) => v.platform === p.platform);
        for (const id of new Set(r?.plan.slots.map((sl) => sl.assetId).filter(Boolean) as string[])) s.contentAssets?.find((a) => a.id === id)?.used.push({ date: x.date, platform: p.platform });
        log(x, "Asset manager", `${platformById(p.platform).name}: package ready (${files.length} file(s))`); emit(s, "content.packaged", "Content studio agent", { date: x.date, platform: p.platform });
        out.push({ kind: "package", day: x, platform: p.platform, files, captions: caps(s, x, p.platform) });
      }
      if (x.platforms.every((p) => x.packaged[p.platform])) { x.status = "done"; log(x, "Supervisor", "All packages delivered"); }
    }
    return { result: null, changed: JSON.stringify([s.contentDays, s.contentAssets?.map((a) => a.used.length)]) !== before };
  });
  out.forEach(notify);
  for (const p of posts) void postOne(p);
  if (start && !g.__contentJob) void runEdit(start);
  return { date, started: start };
}
export const KNOWN_PLATFORMS = PLATFORMS.map((p) => p.id);
void lineById;
