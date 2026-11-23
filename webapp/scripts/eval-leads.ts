// Lead evaluation: how well the app reads real buyer conversations, scored against the owner's own labels ("Truth").
//   npm run eval:leads -- import <file.txt>   add pasted leads (Lead: / Message: / Reply: / Truth:) to the encrypted set
//   npm run eval:leads -- set "Jordan 7003" product=coconut container=none kind=inquiry   correct a label
//   npm run eval:leads -- list                list leads and labels (no message text)
//   npm run eval:leads                        score them: rules only, and with the model when AI_* is set in .env
// The leads stay in data/eval (never in git), encrypted with AES-256-GCM. The key is EVAL_KEY in .env, or data/eval/eval.key (made once, mode 600).
// Results (scores and labels only, no message text) go to data/eval/results-<time>.json.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = process.cwd(), DIR = path.join(ROOT, "data", "eval"), ENC = path.join(DIR, "leads.enc"), KEYF = path.join(DIR, "eval.key");
for (const f of [path.join(ROOT, ".env")]) if (fs.existsSync(f)) for (const l of fs.readFileSync(f, "utf8").split("\n")) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m && !(m[1] in process.env) && m[2] !== "") process.env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }

type Product = "coconut" | "bbq-coconut" | "hardwood" | "sawdust" | null;
interface Turn { from: "buyer" | "owner"; text: string; t?: string }
export interface Case { id: string; country: string; ad?: "shisha" | "bbq" | "charcoal"; turns: Turn[]; truth: { product: Product[]; allProducts?: boolean; container: ("20ft" | "40ft" | null)[]; kind: "inquiry" | "reply" | "unclear"; interest?: string }; notes: string[] }

// ---- storage
function key(): Buffer {
  if (process.env.EVAL_KEY) return crypto.createHash("sha256").update(process.env.EVAL_KEY).digest();
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(KEYF)) fs.writeFileSync(KEYF, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  return Buffer.from(fs.readFileSync(KEYF, "utf8").trim(), "hex");
}
function readSet(): Case[] {
  if (!fs.existsSync(ENC)) return [];
  const b = fs.readFileSync(ENC), d = crypto.createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"));
}
function writeSet(cases: Case[]) {
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key(), iv), body = Buffer.concat([c.update(JSON.stringify(cases), "utf8"), c.final()]);
  fs.writeFileSync(ENC, Buffer.concat([iv, c.getAuthTag(), body]), { mode: 0o600 });
}

// ---- parsing the pasted format
const PROD: Record<string, Product> = { "coconut shisha": "coconut", shisha: "coconut", "bbq coconut": "bbq-coconut", hardwood: "hardwood", sawdust: "sawdust", unknown: null };
export function parse(raw: string): Case[] {
  return raw.split(/^\s*-{3,}\s*$/m).map((b) => b.trim()).filter((b) => /^Lead:/m.test(b)).map((block) => {
    const lines = block.split("\n"), head = lines.find((l) => /^Lead:/.test(l))!.replace(/^Lead:\s*/, "").replace(/@\S+\s*\/\s*/, "").trim();
    const num = head.match(/\b(\d{4})\b/)?.[1] ?? "0000", country = head.replace(/\b\d{4}\b.*$/, "").trim().split(/\s+/).filter((w) => /^[A-Z]/.test(w)).pop() ?? "Unknown";
    const turns: Turn[] = [], notes: string[] = []; let cur: Turn | null = null, inTruth = false; const truthLines: string[] = []; let ad: Case["ad"];
    for (const l of lines.slice(lines.indexOf(lines.find((x) => /^Lead:/.test(x))!) + 1)) {
      const t = l.trim();
      if (/^Truth:/i.test(t)) { inTruth = true; cur = null; truthLines.push(t.replace(/^Truth:\s*/i, "")); continue; }
      if (inTruth) { if (t) truthLines.push(t); continue; }
      const m = t.match(/^(Message|My Reply|Reply)\s*:\s*(.*)$/i);
      if (m) { cur = { from: /message/i.test(m[1]) ? "buyer" : "owner", text: m[2] }; turns.push(cur); continue; }
      const note = t.match(/^\((.*)\)\s*(.*)$/);
      if (note) { const n = note[1].toLowerCase(); if (/ads?\b/.test(n)) ad = /shisha/.test(n) ? "shisha" : /bbq/.test(n) ? "bbq" : "charcoal"; notes.push(note[1]); if (note[2] && cur) cur.text += `\n${note[2]}`; continue; }
      if (cur) cur.text += `\n${l}`;
    }
    for (const x of turns) x.text = x.text.trim();
    const tv = (k: string) => truthLines.join("\n").match(new RegExp(`${k}\\s*=\\s*([^\\n]+)`, "i"))?.[1].trim() ?? "";
    const product = tv("product").split("/").map((x) => x.trim().toLowerCase()).map((x) => (x in PROD ? PROD[x] : null));
    const container = tv("container").split("/").map((x) => x.trim().toLowerCase()).map((x) => (x === "20ft" || x === "40ft" ? x : null)) as ("20ft" | "40ft" | null)[];
    const kind = (tv("kind").toLowerCase() || "inquiry") as Case["truth"]["kind"];
    return { id: `${country} ${num}`, country, ad, turns: turns.filter((x) => x.text), truth: { product: [...new Set(product)], container: [...new Set(container)], kind }, notes };
  });
}

// ---- the timed chat-log format: "[20 Nov, 17:49] BUYER" / "IKO", with EN: and NOTE: lines that are not part of the conversation
const MON: Record<string, string> = { Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06", Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12" };
export function parseChatLog(raw: string, year = "2026"): Case[] {
  const body = raw.split(/^=+\s*\n\s*\d+\.\s+STANDING RULES/m)[0];
  const parts = body.split(/^=+\s*\n\s*\d+\.\s+BUYER\s+/m).slice(1);
  return parts.map((part) => {
    const head = part.split("\n")[0].trim(), country = head.split(/\s+/)[0].replace(/^./, (c) => c.toUpperCase()).replace(/(?<=^.)(.*)/, (x) => x.toLowerCase()), num = head.match(/\d{4}/)?.[0] ?? "0000";
    const turns: Turn[] = []; let cur: Turn | null = null, skip = false;
    for (const l of part.split("\n").slice(1)) {
      const h = l.match(/^\[(\d{1,2}) (\w{3})(?:, (?:about )?(\d{2}):(\d{2})(?:-\d{2}:\d{2})?)?\]\s+(BUYER|IKO)(.*)$/);
      if (h) {
        skip = /replaced/i.test(h[6]); if (skip) { cur = null; continue; }
        const prev = turns.at(-1)?.t, t = `${year}-${MON[h[2]]}-${h[1].padStart(2, "0")}T${h[3] ?? (prev ? prev.slice(11, 13) : "12")}:${h[4] ?? (prev ? String(Number(prev.slice(14, 16)) + 1).padStart(2, "0") : "00")}:00+07:00`;
        cur = { from: h[5] === "BUYER" ? "buyer" : "owner", text: "", t: new Date(t).toISOString() }; turns.push(cur); continue;
      }
      if (/^(EN|NOTE|Attachments?|STATUS|Profile|Source)\b.*:/.test(l) || /^NOTE - /.test(l) || /^-{3,}|^={3,}/.test(l)) { cur = null; continue; }
      if (cur && !skip) cur.text += `${l}\n`;
    }
    for (const x of turns) x.text = x.text.trim();
    return { id: `${country} ${num}`, country, ad: "shisha" as const, turns: turns.filter((x) => x.text), truth: { product: [null], container: [null], kind: "inquiry" as const }, notes: ["imported from a timed chat log"] };
  });
}

// ---- scoring
const CC: Record<string, string> = { Kuwait: "965", Jordan: "962", Macedonia: "389", Iraq: "964", Turkey: "90", Yemen: "967", Lebanon: "961", Egypt: "20", Oman: "968", Russia: "7", Saudi: "966", Australia: "61", Pakistan: "92", Germany: "49" };
const fakePhone = (c: Case) => `+${CC[c.country] ?? "44"} 7${c.id.replace(/\D/g, "").padStart(4, "0")}0${(c.id.length % 9) + 1}21`;
interface Row { interestOk?: boolean; interest?: string; interestWhy?: string; id: string; truth: Case["truth"]; first: { product: Product; container: string | null; kind: string; clarify: boolean; lang?: string }; end: { products: Product[]; container: string | null; inquiries: number; replies: number }; ok: { product: boolean; container: boolean; kind: boolean } }

async function score(cases: Case[], withModel: boolean) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kcmas-eval-"));
  process.env.DATA_FILE = path.join(tmp, "store.json"); process.env.CONTACT_KEY ??= "eval-only-key";
  const saved = { b: process.env.AI_BASE_URL, m: process.env.AI_MODEL };
  if (!withModel) { delete process.env.AI_BASE_URL; delete process.env.AI_MODEL; }
  const { transactAsync, load } = await import("../src/lib/store");
  const { logLeadMessage } = await import("../src/lib/agents/leadin");
  const { addOwnerMessage } = await import("../src/lib/leads/conversation");
  const rows: Row[] = [];
  try {
    for (const c of cases) {
      const phone = fakePhone(c), buyerTurns = c.turns.filter((t) => t.from === "buyer");
      if (!buyerTurns.length) continue;
      let first: Row["first"] | null = null, inquiries = 0, replies = 0; const ids: string[] = [];
      let buyerId: string | null = null;
      for (const t of c.turns) {
        if (t.from === "owner") { if (buyerId) await transactAsync(async (s) => { const b = s.buyers?.[buyerId!]; if (b) addOwnerMessage(s, b, t.text.slice(0, 4000), { t: t.t }); }); continue; }   // your replies: logged, not read as buyer input
        const r = await transactAsync((s) => logLeadMessage(s, phone, t.text.slice(0, 4000), { at: t.t }));
        if ("buyer" in r && r.buyer) buyerId = r.buyer.id;
        if (r.kind === "inquiry") { inquiries++; ids.push(r.inquiry.id); } else if (r.kind === "reply") replies++;
        if (!first && r.kind === "inquiry") first = { product: r.inquiry.parsed.category, container: r.inquiry.parsed.container, kind: r.model?.kind ?? "inquiry", clarify: !!r.inquiry.clarify?.needed, lang: r.model?.lang };
      }
      const s = load(), mine = s.inquiries.filter((i) => ids.includes(i.id));
      const products = [...new Set(mine.flatMap((i) => [i.parsed.category, ...(i.parsed.otherCategories ?? [])]).filter(Boolean))] as Product[];
      const container = [...mine].reverse().find((i) => i.parsed.container)?.parsed.container ?? null;
      const tp = c.truth.product, tc = c.truth.container;
      const okP = c.truth.allProducts ? products.length === tp.length && tp.every((p) => products.includes(p))       // "all of these": the app must find every product
        : tp.includes(null) && !products.length ? true : products.length > 0 && products.every((p) => tp.includes(p));
      const okC = tc.includes(container as never) || (container === null && tc.includes(null));
      const okK = (first?.kind ?? "inquiry") === c.truth.kind;
      const bb = buyerId ? load().buyers?.[buyerId] : undefined;
      if (bb && c.turns.every((t) => t.t)) {                                       // timed conversations: urgency as of two hours after the last message
        const { urgencyOf } = await import("../src/lib/leads/interest");
        const at = Date.parse(c.turns.at(-1)!.t!) + 2 * 3600000, u = urgencyOf(bb, bb.interest?.level ?? "none", at);
        console.log(`  ${c.id}: as of ${new Date(at).toISOString().slice(0, 16)}Z follow-up ${u.urgency}${u.due ? ` (due ${u.due})` : ""}: ${u.why}`);
      }
      rows.push({ interestOk: c.truth.interest ? bb?.interest?.level === c.truth.interest : undefined, interest: bb?.interest?.level, interestWhy: bb?.interest?.reasons.join("; "), id: c.id, truth: c.truth, first: first ?? { product: null, container: null, kind: "none", clarify: false }, end: { products, container, inquiries, replies }, ok: { product: okP, container: okC, kind: okK } });
    }
  } finally {
    for (const [k, v] of [["AI_BASE_URL", saved.b], ["AI_MODEL", saved.m]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return rows;
}

const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : "-");
function report(label: string, rows: Row[]) {
  const n = rows.length, k = (f: keyof Row["ok"]) => rows.filter((r) => r.ok[f]).length;
  console.log(`\n${label}: ${n} conversations`);
  console.log(`  product right     ${k("product")}/${n} (${pct(k("product"), n)})`);
  console.log(`  container right   ${k("container")}/${n} (${pct(k("container"), n)})`);
  console.log(`  kind right        ${k("kind")}/${n} (${pct(k("kind"), n)})`);
  const li = rows.filter((r) => r.interestOk !== undefined);
  if (li.length) console.log(`  interest right    ${li.filter((r) => r.interestOk).length}/${li.length} (${pct(li.filter((r) => r.interestOk).length, li.length)})`);
  console.log(`  first message labelled Needs clarification: ${rows.filter((r) => r.first.clarify).length}/${n}`);
  console.log("\n  lead            truth product / container / kind        app: products / container / kind   first msg: product, clarify");
  for (const r of rows) {
    const t = `${r.truth.allProducts ? "all:" : ""}${r.truth.product.map((x) => x ?? "unknown").join("|")} / ${r.truth.container.map((x) => x ?? "none").join("|")} / ${r.truth.kind}`;
    const a = `${r.end.products.join("|") || "unknown"} / ${r.end.container ?? "none"} / ${r.first.kind}`;
    const marks = `${r.ok.product ? "✓" : "✗"}${r.ok.container ? "✓" : "✗"}${r.ok.kind ? "✓" : "✗"}`;
    console.log(`  ${marks} ${r.id.padEnd(14)} ${t.padEnd(40)} ${a.padEnd(34)} ${r.first.product ?? "unknown"}, ${r.first.clarify ? "yes" : "no"}`);
    if (r.interest) console.log(`        interest: ${r.interest} (${r.interestWhy})`);
  }
}

async function main() {
  const [cmd, file] = process.argv.slice(2);
  if (cmd === "import") {
    if (!file || !fs.existsSync(file)) { console.error("Give the pasted text file: npm run eval:leads -- import leads.txt"); process.exit(1); }
    const add = parse(fs.readFileSync(file, "utf8")), set = readSet(), ids = new Set(add.map((c) => c.id));
    writeSet([...set.filter((c) => !ids.has(c.id)), ...add]);
    console.log(`Imported ${add.length} lead(s); ${readSet().length} in the encrypted set. Delete the plain text file now.`);
    for (const c of add) console.log(`  ${c.id}: ${c.turns.filter((t) => t.from === "buyer").length} buyer message(s), ${c.turns.filter((t) => t.from === "owner").length} reply(ies), ad ${c.ad ?? "-"}, truth ${JSON.stringify(c.truth)}`);
    return;
  }
  if (cmd === "import-chat") {
    if (!file || !fs.existsSync(file)) { console.error("Give the chat log file."); process.exit(1); }
    const add = parseChatLog(fs.readFileSync(file, "utf8")), set = readSet(), old = new Map(set.map((c) => [c.id, c]));
    for (const c of add) { const prev = old.get(c.id); if (prev) c.truth = prev.truth; }        // a fuller version of a known lead keeps its labels
    writeSet([...set.filter((c) => !add.some((a) => a.id === c.id)), ...add]);
    for (const c of add) console.log(`  ${c.id}: ${c.turns.filter((t) => t.from === "buyer").length} buyer / ${c.turns.filter((t) => t.from === "owner").length} reply, ${c.turns[0]?.t} to ${c.turns.at(-1)?.t}${old.has(c.id) ? " (replaced, labels kept)" : " (new, needs labels)"}`);
    return;
  }
  if (cmd === "set") {
    const set = readSet(), c = set.find((x) => x.id.toLowerCase() === (file ?? "").toLowerCase()); if (!c) { console.error(`No lead "${file}".`); process.exit(1); }
    for (const kv of process.argv.slice(4)) {
      const [k, v] = kv.split("="); const vals = (v ?? "").split("|").map((x) => x.trim().toLowerCase());
      if (k === "product") { const all = vals[0]?.startsWith("all:"); if (all) vals[0] = vals[0].slice(4); c.truth.allProducts = all || undefined; c.truth.product = [...new Set(vals.map((x) => (x in PROD ? PROD[x] : x === "coconut" ? "coconut" : x === "bbq-coconut" ? "bbq-coconut" : null)))] as Product[]; }
      else if (k === "interest") c.truth.interest = vals.join(" ");
      else if (k === "container") c.truth.container = [...new Set(vals.map((x) => (x === "20ft" || x === "40ft" ? x : null)))] as ("20ft" | "40ft" | null)[];
      else if (k === "kind") c.truth.kind = vals[0] as Case["truth"]["kind"];
    }
    writeSet(set); console.log(`${c.id}: ${JSON.stringify(c.truth)}`); return;
  }
  if (cmd === "list") { for (const c of readSet()) console.log(`${c.id.padEnd(15)} ${c.turns.length} turns, ad ${c.ad ?? "-"}, ${JSON.stringify(c.truth)}`); return; }
  const set = readSet(); if (!set.length) { console.log("No leads yet. Import some first."); return; }
  const rules = await score(set, false); report("Rules only", rules);
  const model = process.env.AI_BASE_URL && process.env.AI_MODEL ? await score(set, true) : null;
  if (model) report(`With model (${process.env.AI_MODEL_READER || process.env.AI_MODEL})`, model); else console.log("\nNo model in .env: only the rules were scored.");
  const out = path.join(DIR, `results-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(out, JSON.stringify({ t: new Date().toISOString(), n: set.length, rules, model }, null, 1), { mode: 0o600 });
  console.log(`\nSaved scores (no message text) to ${path.relative(ROOT, out)}`);
  // The Lead reader's scorecard reads this: percentages only, no lead names or message text.
  const best = model ?? rules, share = (f: keyof Row["ok"]) => best.filter((r) => r.ok[f]).length / best.length, li = best.filter((r) => r.interestOk !== undefined);
  fs.writeFileSync(path.join(DIR, "summary.json"), JSON.stringify({ t: new Date().toISOString(), n: best.length, mode: model ? "model" : "rules",
    product: share("product"), container: share("container"), kind: share("kind"), interest: li.length ? li.filter((r) => r.interestOk).length / li.length : null }), { mode: 0o600 });
}
void main();
