// Is KCMAS set up right on this machine?   npm run doctor
//   npm run doctor -- resume       lifts a pause of the plan (after signing in again, or when your limit was raised)
//   npm run doctor -- clear-demo   removes the example orders, invoices, shipment and leads the app came with (a copy of the data is kept)
// Changes nothing without one of these words. Prints no keys, tokens, numbers of buyers or prices.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd(), ENV = path.join(ROOT, ".env"), word = process.argv[2] ?? "";
if (fs.existsSync(ENV)) for (const l of fs.readFileSync(ENV, "utf8").split("\n")) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (m && !(m[1] in process.env) && m[2] !== "") process.env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
process.env.TZ = process.env.APP_TZ || "Asia/Jakarta";
let bad = 0, warn = 0;
const ok = (t: string) => console.log(`  ok     ${t}`), note = (t: string) => { warn++; console.log(`  look   ${t}`); }, fail = (t: string) => { bad++; console.log(`  FIX    ${t}`); }, head = (t: string) => console.log(`\n${t}`), has = (k: string) => !!process.env[k]?.trim();

async function main() {
  const { load, transact, audit, dataFile } = await import("../src/lib/store"), { planOn, planCommand, planCall, planPaused, planUsage, planCaps, clearPlanPause, PLAN_MODELS, PlanError } = await import("../src/lib/ai/plan");
  const { isExamplePrice } = await import("../src/lib/leads/fill"), { sampleOrder, sampleLead } = await import("../src/lib/sales/money"), { settingsOf } = await import("../src/lib/sales/prospect"), { autopilotOf } = await import("../src/lib/sales/autopilot");
  if (word === "resume") { clearPlanPause(); console.log("The plan is no longer paused. The next call tries it again."); return; }
  if (word === "clear-demo") {
    const f = dataFile(); if (!fs.existsSync(f)) { console.log("There is no data file yet: nothing to clear."); return; } const copy = path.join(path.dirname(f), `store.before-clear-demo-${Date.now()}.json`); fs.copyFileSync(f, copy);
    const n = transact((s) => {
      const o = new Set(s.orders.filter(sampleOrder).map((x) => x.id)), l = new Set(s.leads.filter(sampleLead).map((x) => x.id)), c = [o.size, l.size]; s.orders = s.orders.filter((x) => !o.has(x.id)); s.invoices = s.invoices.filter((x) => !o.has(x.orderId)); s.shipments = s.shipments.filter((x) => !o.has(x.orderId)); s.leads = s.leads.filter((x) => !l.has(x.id));
      for (const [id, r] of Object.entries(s.leadRecords ?? {})) if (r.prospectId && l.has(r.prospectId)) delete s.leadRecords![id];
      for (const [id, b] of Object.entries(s.buyers ?? {})) if (!b.thread?.length && b.counts.inquiries === 0 && b.timeline.some((x) => x.type === "order") && b.timeline.every((x) => !x.ref || o.has(x.ref))) { delete s.buyers![id]; for (const [rid, r] of Object.entries(s.leadRecords ?? {})) if (r.buyerId === id) delete s.leadRecords![rid]; }
      for (const p of s.proposals) { const d = p.action.data as { orderId?: string; leadId?: string; invoiceId?: string }; if (p.status === "pending" && ((d.orderId && o.has(d.orderId)) || (d.leadId && l.has(d.leadId)) || (d.invoiceId && !s.invoices.some((v) => v.id === d.invoiceId)))) { p.status = "rejected"; p.decidedAt = new Date().toISOString(); p.reason = { code: "other", text: "example data removed" }; } }
      audit(s, "owner", "demo.cleared", `${c[0]} example order(s) and ${c[1]} example lead(s) removed`); return c;
    });
    console.log(`Removed ${n[0]} example order(s) with their invoices and shipment, and ${n[1]} example lead(s). The data as it was: ${path.relative(ROOT, copy)}`); return;
  }

  head("Machine"); const v = Number(process.versions.node.split(".")[0]); if (v >= 20) ok(`Node ${process.versions.node}`); else fail(`Node ${process.versions.node} is too old: install Node 22 from nodejs.org`);
  if (fs.existsSync(ENV)) ok(".env found"); else fail("no webapp/.env: copy .env.example to .env and fill it in");

  if (process.platform === "darwin") { if (fs.existsSync(path.join(process.env.HOME ?? "", "Library/LaunchAgents/com.krakacoal.kcmas.plist"))) ok("starts by itself when you log in (npm run autostart -- status)"); else note("does not start by itself: npm run autostart turns that on"); }

  head("Model (your plan)");
  if (!planOn()) { if (has("AI_BASE_URL") && has("AI_MODEL")) ok(`another provider is set (${process.env.AI_MODEL}); finding buyers needs AI_PROVIDER=plan or a search key`); else fail("no model: put AI_PROVIDER=plan in webapp/.env. Until then everything runs on rules, without translation, drafting or finding buyers"); }
  else {
    const cmd = planCommand(); let ver = ""; try { ver = execFileSync(cmd, ["--version"], { encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "ignore"] }).trim(); ok(`command-line app: ${ver}`); } catch { fail("the plan's command-line app is not installed. Install it (see README, Your plan as the model), open it once in the terminal and sign in with your plan"); }
    if (process.env.ANTHROPIC_API_KEY) ok("an API key is set on this machine; KCMAS leaves it out of its calls, so it is not billed");
    const p = planPaused(); if (p) note(`paused until ${new Date(p.until).toLocaleString()}: ${p.why}. After fixing it: npm run doctor -- resume`);
    else if (ver) for (const role of ["reader", "writer"] as const) { const t0 = Date.now(); try { const r = await planCall({ role, system: "You answer a connection test.", user: "Is charcoal made from wood or coconut shell combustible? Answer yes or no.", schema: { type: "object", properties: { answer: { type: "string" } }, required: ["answer"], additionalProperties: false }, timeoutMs: 90000 }); if ((r.json as { answer?: string })?.answer) ok(`${role}: ${r.model} answered in ${((Date.now() - t0) / 1000).toFixed(1)} s`); else fail(`${role}: an answer in the wrong form. Update the command-line app`); } catch (e) { const x = e as InstanceType<typeof PlanError>; fail(`${role} (${PLAN_MODELS[role].model}): ${x.message}`); if (x.kind === "setup") break; } }
    const u = planUsage(), c = planCaps(); ok(`today: ${u.calls} of ${c.calls} calls, ${u.searches} of ${c.searches} web searches (AI_PLAN_DAILY_CALLS, AI_PLAN_DAILY_SEARCHES)`);
  }

  head("Data"); if (!fs.existsSync(dataFile())) note("no data file yet: it is made at the first start, with example data");
  else {
    const s = load(), ex = s.products.filter(isExamplePrice).length, so = s.orders.filter(sampleOrder).length, sl = s.leads.filter(sampleLead).length, b = s.reliability?.lastBackup; ok(`${s.inquiries.length} inquiries, ${s.orders.length - so} order(s) of your own, ${s.leads.length - sl} lead(s) of your own`);
    if (ex) fail(`${ex} of ${s.products.length} products still have the example price: set list and supplier prices on the Products page. KCMAS never quotes an example price`); else ok("all prices are yours");
    if (s.suppliers.some((x) => x.active && x.paymentTerms === "not entered")) note("supplier payment terms are not entered (Suppliers page)");
    if (so || sl) note(`${so} example order(s) and ${sl} example lead(s) are still in your data and show up in the lists: npm run doctor -- clear-demo removes them`);
    if (b && Date.now() - Date.parse(b) < 2 * 86400000) ok(`last backup ${new Date(b).toLocaleString()}`); else note("no backup in the last two days: it is made while the app runs with its scheduler");
    const pr = settingsOf(s), a = autopilotOf(s); ok(`finding buyers: ${pr.on ? `daily at ${pr.time}, ${pr.searches} search(es), ${pr.drafts} message(s)` : "off"}; prepared by itself: ${Object.entries(a).filter(([, x]) => x).map(([k]) => k).join(", ") || "nothing"}`);

    head("Telegram bots"); const { makeApi } = await import("../src/lib/telegram-core");
    for (const [name, key, chat] of [["Bot Operasi", "TELEGRAM_OPS_BOT_TOKEN", s.settings.opsBot?.chatId], ["Leads bot", "TELEGRAM_LEADS_BOT_TOKEN", s.settings.leadsBot?.chatId], ["Content bot", has("TELEGRAM_CONTENT_BOT_TOKEN") ? "TELEGRAM_CONTENT_BOT_TOKEN" : "TELEGRAM_BOT_TOKEN", s.settings.content?.telegram?.chatId]] as [string, string, number | undefined][]) {
      if (!has(key)) { note(`${name}: ${key} is not set`); continue; } try { const me = (await makeApi(process.env[key]!).call("getMe", {})) as { username?: string }; if (chat) ok(`${name}: @${me.username}, paired`); else note(`${name}: @${me.username} works but is not paired yet (Settings page)`); } catch (e) { fail(`${name}: ${(e as Error).message}`); }
    }
  }
  head("Login"); const { authSetup } = await import("../src/lib/auth/session"), { probe } = await import("../src/lib/auth/website"), door = authSetup(process.env);
  if (!door.on) note("no password is set: KCMAS opens on this computer only, and stays closed on any web address. To switch the login on: npm run login:setup");
  else {
    if (!door.password) note("there is no emergency password (APP_PASSWORD): when the website is down nobody can sign in"); else if (door.password.length < 12) fail("APP_PASSWORD is short, and the login page can be on the internet: make it at least 12 characters, or empty it and run npm run login:setup"); else ok("emergency password set");
    if (!door.website) note("sign in with your website accounts is not connected: npm run login:setup");
    else { const p = await probe(door.website); if (p.key.ok) ok("the website's sign-in key works"); else fail(p.key.message); if (p.site.ok) ok(`${door.website.url} answers who is an Admin`); else fail(`${door.website.url}: ${p.site.message}${p.site.detail ? ` (${p.site.detail})` : ""}`); }
  }
  head("Connections"); for (const [t, k] of [["krakacoal.com leads and blog", "SITE_EMAIL"], ["WhatsApp Business", "WHATSAPP_TOKEN"], ["vessel positions", "AISSTREAM_API_KEY"]] as const) console.log(`  ${has(k) ? "on " : "off"}    ${t} (${k})`);
  console.log(`\n${bad ? `${bad} thing(s) to fix` : "Everything needed is in place"}${warn ? `, ${warn} to look at` : ""}.`); process.exitCode = bad ? 1 : 0;
}
main().catch((e) => { console.error(`The check stopped: ${(e as Error).message}`); process.exitCode = 1; });
