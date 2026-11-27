/** B/L check (Documents agent, Workstream 4): reads a bill of lading draft and checks it against the order and the booking before it is final.
 *  A wrong consignee, port, weight or HS code on the B/L can hold the cargo at destination or stop a letter-of-credit payment, and it is cheap
 *  to fix while the B/L is still a draft. Reading is by rules only (labelled fields, container numbers, weights); a field the rules cannot find
 *  is reported as not found, never guessed. The result is one proposal (bl_review):
 *   - everything matches: accept it, which marks the B/L as done on the shipment and keeps its number;
 *   - something is wrong or missing: a correction request to the forwarder, which the owner can edit and then sends himself.
 *  The rule set follows the document checks (R1 to R7) and two customs checks (HS code, value per kg) of the port ecosystem group project,
 *  rewritten for an exporter. The value-per-kg check compares the document with the order's own price, never with a stored price list. */
import type { Order, Shipment, Store } from "../types";
import { audit, propose } from "../store";
import { decide } from "../governance";
import { HS } from "./docs";
import { findPort, norm } from "./ports";

export interface BlFields {
  blNo?: string; shipper?: string; consignee?: string; notify?: string; vessel?: string; voyage?: string; pol?: string; pod?: string;
  containers: { count?: number; size?: "20ft" | "40ft" }; containerNos: string[]; grossKg?: number; netKg?: number; packages?: number;
  hs?: string; description?: string; freight?: "prepaid" | "collect"; onBoard?: string; issued?: string; originals?: number; valueUsd?: number;
}
export type Level = "ok" | "warn" | "wrong" | "missing";
export interface BlFinding { rule: string; level: Level; text: string; fix?: string }
export interface BlCheck { shipmentId: string; orderId: string; at: string; fields: BlFields; findings: BlFinding[]; accept: boolean; proposalId?: string }

export const AGENT = "Documents agent";
const LABELS: [keyof BlFields, RegExp][] = [
  ["blNo", /^(?:b\s*\/?\s*l|bill of lading)\s*(?:no|number|#)\.?\s*[:.]?\s*/i],
  ["shipper", /^shipper(?:\s*\/\s*exporter)?\s*[:.]?\s*/i],
  ["consignee", /^consignee\s*[:.]?\s*/i],
  ["notify", /^notify(?:\s*party)?\s*[:.]?\s*/i],
  ["vessel", /^(?:ocean\s+)?vessel(?:\s*(?:name|\/\s*voy(?:age)?(?:\s*no\.?)?))?\s*[:.]?\s*/i],
  ["voyage", /^voy(?:age)?\s*(?:no\.?)?\s*[:.]?\s*/i],
  ["pol", /^port of loading\s*[:.]?\s*/i],
  ["pod", /^port of discharge\s*[:.]?\s*/i],
  ["description", /^(?:description of goods|description)\s*[:.]?\s*/i],
  ["onBoard", /^(?:shipped on board|on board date|laden on board)(?:\s*date)?\s*[:.]?\s*/i],
  ["issued", /^(?:place and date of issue|date of issue|issue date)\s*[:.]?\s*/i],
];

const num = (x: string) => { const t = x.replace(/[^\d.,]/g, ""); const v = Number(/,\d{3}(\D|$)/.test(t) || /\.\d{3},/.test(t) ? t.replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", ".") : t.replace(/,/g, "")); return isFinite(v) && v > 0 ? v : undefined; };
const kg = (line: string) => { const m = line.match(/([\d][\d.,]*)\s*(kgs?|kilos?|mt|tons?|tonnes?)\b/i); if (!m) return undefined; const v = num(m[1]); if (!v) return undefined; return /^(mt|ton|tonne)/i.test(m[2]) ? v * 1000 : v; };
const date = (x?: string) => {
  if (!x) return undefined; const m1 = x.match(/(\d{4})-(\d{2})-(\d{2})/); if (m1) return `${m1[1]}-${m1[2]}-${m1[3]}`;
  const m2 = x.match(/(\d{1,2})[\s\-/.]([A-Za-z]{3,9}|\d{1,2})[\s\-/.,]+(\d{4})/); if (!m2) return undefined;
  const mon = /^\d+$/.test(m2[2]) ? Number(m2[2]) : ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(m2[2].slice(0, 3).toLowerCase()) + 1;
  if (mon < 1 || mon > 12) return undefined; return `${m2[3]}-${String(mon).padStart(2, "0")}-${m2[1].padStart(2, "0")}`;
};

/** Reads the fields from pasted B/L text (a forwarder's draft from an email or a PDF copied as text). */
export function parseBl(text: string): BlFields {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim());
  const f: BlFields = { containers: {}, containerNos: [] };
  const next = (i: number) => { for (let k = i + 1; k < Math.min(lines.length, i + 3); k++) if (lines[k] && !LABELS.some(([, re]) => re.test(lines[k]))) return lines[k]; return undefined; };
  lines.forEach((l, i) => {
    for (const [key, re] of LABELS) {
      if (!re.test(l) || (f as any)[key]) continue;
      const v = l.replace(re, "").trim() || next(i);
      if (!v) continue;
      if (key === "vessel" && /\bvoy|\//i.test(l) && /[/]/.test(v)) { const [a, b] = v.split("/"); (f as any).vessel = a.trim(); f.voyage ??= b?.trim() || undefined; }
      else (f as any)[key] = v;
    }
    if (/gross\s*(weight|wt)/i.test(l)) f.grossKg ??= kg(l) ?? kg(next(i) ?? "");
    if (/net\s*(weight|wt)/i.test(l)) f.netKg ??= kg(l) ?? kg(next(i) ?? "");
    if (/freight\s+prepaid/i.test(l)) f.freight ??= "prepaid"; else if (/freight\s+collect/i.test(l)) f.freight ??= "collect";
    const hs = l.match(/\bh\.?\s*s\.?\s*(?:code)?\s*[:.]?\s*(\d{4}[.\s]?\d{2}(?:[.\s]?\d{2,4})?)/i); if (hs) f.hs ??= hs[1].replace(/[.\s]/g, "");
    const pk = l.match(/(\d[\d.,]*)\s*(bags|cartons|packages|pkgs|boxes)\b/i); if (pk) f.packages ??= num(pk[1]);
    const ct = l.match(/(\d+)\s*[xX×]\s*(20|40)\s*['’]?\s*(?:ft|gp|dv|hc|hq|st)?\b/i) ?? l.match(/\b(\d+)\s*(?:x\s*)?(20|40)\s*(?:ft|gp|dv|hc|hq)\b/i);
    if (ct) { f.containers.count ??= Number(ct[1]); f.containers.size ??= ct[2] === "20" ? "20ft" : "40ft"; }
    const org = l.match(/(?:no\.?|number) of original\w*(?:\s*b\s*\/?\s*l)?\s*[:.]?\s*(\w+)/i); if (org) f.originals ??= /three|3/i.test(org[1]) ? 3 : /two|2/i.test(org[1]) ? 2 : /one|1/i.test(org[1]) ? 1 : undefined;
    const val = l.match(/(?:invoice|fob|cif|cfr|declared)\s*value\s*[:.]?\s*(?:usd|us\$|\$)\s*([\d.,]+)/i); if (val) f.valueUsd ??= num(val[1]);
    for (const c of l.toUpperCase().matchAll(/\b([A-Z]{4})\s?(\d{6})\s?-?(\d)\b/g)) { const n = `${c[1]}${c[2]}${c[3]}`; if (!f.containerNos.includes(n)) f.containerNos.push(n); }
  });
  if (!f.containers.count && f.containerNos.length) f.containers.count = f.containerNos.length;
  if (f.onBoard) f.onBoard = date(f.onBoard) ?? f.onBoard;
  if (f.issued) f.issued = date(f.issued) ?? f.issued;
  if (f.blNo) f.blNo = f.blNo.split(/\s{2,}/)[0].trim();
  return f;
}

const STOP = new Set(["co", "company", "ltd", "limited", "llc", "inc", "sarl", "gmbh", "bv", "sa", "srl", "plc", "pt", "tic", "san", "ve", "as", "fze", "fzco", "est", "trading", "import", "export", "and", "the"]);
const words = (x: string) => new Set(norm(x).split(" ").filter((w) => w.length > 1 && !STOP.has(w)));
/** Share of the buyer's name words found in the B/L party (0 to 1). */
export function nameMatch(party: string, buyer: string): number { const b = words(buyer), p = words(party); if (!b.size) return 0; let n = 0; for (const w of b) if (p.has(w)) n++; return n / b.size; }
const same = (a: string, b: string) => { const x = norm(a).replace(/^(mv|m v|mt|ms)\s+/, ""), y = norm(b).replace(/^(mv|m v|mt|ms)\s+/, ""); return !!x && x === y; };
const PREPAID = new Set(["CIF", "CFR", "CNF", "CPT", "CIP", "DAP", "DDP"]);

/** Checks the B/L fields against the order and the booking. */
export function checkBl(f: BlFields, o: Order, sh: Shipment): BlFinding[] {
  const out: BlFinding[] = [], add = (rule: string, level: Level, text: string, fix?: string) => out.push({ rule, level, text, ...(fix ? { fix } : {}) });
  // R1 parties
  if (!f.consignee) add("R1 Consignee", "missing", "Consignee not found in the text.", "Please show the consignee in full.");
  else if (/\bto (the )?order\b/i.test(f.consignee)) {
    add("R1 Consignee", "ok", `"To order" B/L (usual with a letter of credit).`);
    if (!f.notify) add("R1 Notify party", "missing", "Notify party not found. With a to-order B/L it should be the buyer.", `Please show ${o.buyer} as notify party.`);
    else if (nameMatch(f.notify, o.buyer) < 0.5) add("R1 Notify party", "wrong", `Notify party "${f.notify}" does not look like the buyer ${o.buyer}.`, `Notify party should be ${o.buyer}.`);
    else add("R1 Notify party", "ok", `Notify party is the buyer.`);
  } else if (nameMatch(f.consignee, o.buyer) < 0.5) add("R1 Consignee", "wrong", `Consignee "${f.consignee}" does not match the buyer ${o.buyer}.`, `Consignee should be ${o.buyer}, as on the order and the invoice (unless the buyer asked for another name in writing).`);
  else add("R1 Consignee", "ok", "Consignee matches the buyer.");
  // R2 ports
  const pod = findPort(f.pod), dest = findPort(o.destination);
  if (!f.pod) add("R2 Port of discharge", "missing", "Port of discharge not found.", `Please show the port of discharge: ${o.destination}.`);
  else if (dest ? pod?.name !== dest.name : !norm(f.pod).includes(norm(o.destination))) add("R2 Port of discharge", "wrong", `Port of discharge "${f.pod}" is not ${o.destination}.`, `Port of discharge should be ${o.destination}, ${o.country}.`);
  else add("R2 Port of discharge", "ok", `Port of discharge is ${o.destination}.`);
  const pol = findPort(f.pol);
  if (!f.pol) add("R3 Port of loading", "missing", "Port of loading not found.", "Please show the port of loading.");
  else if (!pol?.load) add("R3 Port of loading", "warn", `Port of loading "${f.pol}" is not one of the Indonesian load ports in the table. Check it is right.`);
  else add("R3 Port of loading", "ok", `Port of loading is ${pol.name}.`);
  // R4 vessel
  if (!f.vessel) add("R4 Vessel", "missing", "Vessel not found.", "Please show the vessel and voyage.");
  else if (sh.vessel && !same(f.vessel, sh.vessel)) add("R4 Vessel", "wrong", `Vessel on the B/L is "${f.vessel}", the booking says ${sh.vessel}. If the cargo was rolled to another vessel, the booking and the buyer need to know.`, `Please confirm the vessel: our booking is on ${sh.vessel}.`);
  else add("R4 Vessel", "ok", `Vessel matches the booking (${sh.vessel}).`);
  // R5 weights
  const want = o.qtyT * 1000, w = f.netKg ?? f.grossKg;
  if (!w) add("R5 Weight", "missing", "No net or gross weight found.", "Please show the gross and net weight in kg.");
  else {
    const base = f.netKg ?? f.grossKg!, gap = (base - want) / want;
    if (Math.abs(gap) > 0.02) add("R5 Weight", "wrong", `${f.netKg ? "Net" : "Gross"} weight ${Math.round(base).toLocaleString("en-US")} kg against ${want.toLocaleString("en-US")} kg ordered (${gap > 0 ? "+" : ""}${(gap * 100).toFixed(1)}%).`, `Weight should match the packing list (${want.toLocaleString("en-US")} kg net).`);
    else add("R5 Weight", "ok", `Weight is within 2% of the ${want.toLocaleString("en-US")} kg ordered.`);
    if (f.netKg && f.grossKg && (f.grossKg < f.netKg || (f.grossKg - f.netKg) / f.netKg > 0.08)) add("R5 Gross and net", "warn", `Gross ${Math.round(f.grossKg).toLocaleString("en-US")} kg and net ${Math.round(f.netKg).toLocaleString("en-US")} kg do not fit (packing is usually 1 to 6%).`, "Please check gross and net weight against the packing list.");
  }
  // R6 containers
  const per = o.container === "40ft" ? 27 : 17, need = Math.max(1, Math.ceil(o.qtyT / per));
  if (!f.containers.size && !f.containers.count) add("R6 Containers", "missing", "Container type and number not found.", "Please show the container numbers and type.");
  else {
    if (f.containers.size && f.containers.size !== o.container) add("R6 Container type", "wrong", `B/L shows ${f.containers.size}, the order is ${o.container}.`, `Container type should be ${o.container}.`);
    if (f.containers.count && f.containers.count !== need) add("R6 Container count", "warn", `${f.containers.count} container(s) on the B/L; ${o.qtyT} t usually needs ${need} x ${o.container}. Fine if that is how it was loaded.`);
    if ((!f.containers.size || f.containers.size === o.container) && (!f.containers.count || f.containers.count === need)) add("R6 Containers", "ok", `${f.containers.count ?? need} x ${f.containers.size ?? o.container}${f.containerNos.length ? ` (${f.containerNos.join(", ")})` : ""}.`);
  }
  // R7 goods: HS code and description
  const hsWant = HS[o.category].code.replace(".", "");
  if (!f.hs) add("R7 HS code", "warn", `No HS code found. Many destinations want it on the B/L: ${HS[o.category].code}.`, `Please add HS code ${HS[o.category].code}.`);
  else if (!f.hs.startsWith(hsWant)) add("R7 HS code", "wrong", `HS code ${f.hs} differs from ${HS[o.category].code} on the invoice. Customs at destination checks they agree.`, `HS code should be ${HS[o.category].code}, as on the invoice and the export declaration.`);
  else add("R7 HS code", "ok", `HS code ${HS[o.category].code}.`);
  const desc = norm(f.description ?? "");
  if (!desc) add("R7 Description", "missing", "Description of goods not found.", "Please show the description of goods as on the invoice.");
  else if (!/charcoal|briquet/.test(desc)) add("R7 Description", "wrong", "The description does not say charcoal or briquettes.", "The description should match the invoice (charcoal briquettes).");
  else if ((o.category === "coconut" || o.category === "bbq-coconut") && /hardwood|sawdust/.test(desc)) add("R7 Description", "wrong", "The description names another raw material than the order.", "The description should say coconut shell charcoal briquettes.");
  else add("R7 Description", "ok", "Description names the goods.");
  // R8 freight terms against the Incoterm
  const wantFreight = PREPAID.has(o.incoterm) ? "prepaid" : "collect";
  if (!f.freight) add("R8 Freight", "warn", `"Freight ${wantFreight}" not found. Under ${o.incoterm} it should say so.`);
  else if (f.freight !== wantFreight) add("R8 Freight", "wrong", `B/L says freight ${f.freight}, but under ${o.incoterm} it is ${wantFreight}.`, `Please mark freight ${wantFreight} (${o.incoterm}).`);
  else add("R8 Freight", "ok", `Freight ${f.freight}, as ${o.incoterm} needs.`);
  // R9 shipment date
  if (f.onBoard && /^\d{4}-\d{2}-\d{2}$/.test(f.onBoard)) {
    if (f.onBoard > o.deadline) add("R9 Shipment date", "wrong", `Shipped on board ${f.onBoard}, after the latest shipment date ${o.deadline}. Under a letter of credit the bank can refuse it.`, "The on-board date is after the latest shipment date: please check before the B/L is issued.");
    else add("R9 Shipment date", "ok", `On board ${f.onBoard}, before the latest shipment date ${o.deadline}.`);
  } else add("R9 Shipment date", "warn", "No on-board date yet. Normal on an early draft; check it on the final B/L.");
  // R10 value per kg, against the order itself
  if (f.valueUsd && w) {
    const perKg = f.valueUsd / w, ordered = o.priceUsdT / 1000, gap = (perKg - ordered) / ordered;
    if (Math.abs(gap) > 0.05) add("R10 Value", "warn", `Value on the document is ${(gap > 0 ? "+" : "")}${(gap * 100).toFixed(0)}% off the order's price per kg. Customs on either side may query a mismatch with the invoice.`, "Please make the declared value match the commercial invoice.");
    else add("R10 Value", "ok", "Declared value matches the order.");
  }
  if (!f.blNo) add("B/L number", "missing", "B/L number not found.", "Please send the draft with its B/L number.");
  return out;
}

/** Checks pasted B/L text for an order and files one proposal. Replaces an older pending B/L proposal for the same shipment. */
export function reviewBl(s: Store, orderId: string, text: string, by = "owner", now = Date.now()): BlCheck {
  const o = s.orders.find((x) => x.id === orderId.toUpperCase()); if (!o) throw new Error(`No order ${orderId}.`);
  const sh = s.shipments.find((x) => x.orderId === o.id); if (!sh) throw new Error(`${o.id} has no shipment booked yet.`);
  if (text.trim().length < 40) throw new Error("Paste the whole B/L draft text (at least the parties, ports, vessel, weights and description).");
  const fields = parseBl(text), findings = checkBl(fields, o, sh);
  const bad = findings.filter((x) => x.level === "wrong" || x.level === "missing"), warn = findings.filter((x) => x.level === "warn");
  const accept = !bad.length;
  for (const p of s.proposals.filter((x) => x.status === "pending" && x.action.type === "bl_review" && (x.action.data as any)?.shipmentId === sh.id))
    decide(s, p.id, "rejected", "system (newer B/L draft)", { system: true, reason: { code: "timing", text: "A newer B/L draft replaced it." } });
  const text2 = accept
    ? [`The B/L ${fields.blNo} matches order ${o.id} and booking ${sh.id}.`, ...(warn.length ? ["", "To look at, not blocking:", ...warn.map((x) => `- ${x.text}`)] : []), "", "Approve to mark the B/L as done on the shipment."].join("\n")
    : [`Dear team,`, "", `Thank you for the B/L draft${fields.blNo ? ` ${fields.blNo}` : ""} for our order ${o.id}${sh.vessel ? ` on ${sh.vessel}` : ""}. Before it is issued, please correct the following:`, "",
      ...bad.map((x, i) => `${i + 1}. ${x.fix ?? x.text}`), ...(warn.filter((x) => x.fix).length ? ["", "Please also check:", ...warn.filter((x) => x.fix).map((x) => `- ${x.fix}`)] : []),
      "", "Please send the revised draft for our approval.", "", "Best regards"].join("\n");
  const p = propose(s, { agent: AGENT, level: 2,
    title: accept ? `B/L ${fields.blNo} matches ${o.id}: accept it` : `B/L draft for ${o.id}: ${bad.length} thing(s) to correct`,
    summary: accept ? `All ${findings.filter((x) => x.level === "ok").length} checks match${warn.length ? `, ${warn.length} note(s) to look at` : ""}.` : bad.map((x) => `${x.rule}: ${x.text}`).join(" "),
    detail: text2, action: { type: "bl_review", data: { shipmentId: sh.id, orderId: o.id, leadId: o.leadId, accept, blNo: fields.blNo, text: text2 } } });
  const check: BlCheck = { shipmentId: sh.id, orderId: o.id, at: new Date(now).toISOString(), fields, findings, accept, proposalId: p.id };
  (s.blChecks ??= {})[sh.id] = check;
  audit(s, by, "bl.checked", `${sh.id} (${o.id}): ${accept ? "matches" : `${bad.length} to correct`}`);
  return check;
}

export const MARK = { ok: "OK", warn: "Check", wrong: "WRONG", missing: "MISSING" } as const;
export const checkText = (c: BlCheck) => [`B/L check for ${c.orderId}: ${c.accept ? "matches the order" : "needs corrections"}`, ...c.findings.filter((x) => x.level !== "ok").map((x) => `${MARK[x.level]} ${x.rule}: ${x.text}`), `${c.findings.filter((x) => x.level === "ok").length} check(s) OK.`].join("\n");

/** From an old or foreign B/L with no order here: just the vessel to watch (name without the voyage, IMO if printed, port of discharge). */
export function vesselFromBl(text: string): { vessel?: string; imo?: string; dest?: string; blNo?: string } {
  const f = parseBl(text), imo = text.match(/\bIMO\s*(?:no\.?|number)?\s*[:.]?\s*(\d{7})\b/i)?.[1];
  const vessel = f.vessel?.replace(/\s+(?:v\.?|voy\.?|voyage)\s*\S+$/i, "").replace(/\s+\d{2,4}[A-Z]?$/i, "").trim();
  const pod = findPort(f.pod);
  return { ...(vessel ? { vessel } : {}), ...(imo ? { imo } : {}), ...(pod ? { dest: pod.name } : f.pod ? { dest: f.pod.split(",")[0].trim() } : {}), ...(f.blNo ? { blNo: f.blNo } : {}) };
}
