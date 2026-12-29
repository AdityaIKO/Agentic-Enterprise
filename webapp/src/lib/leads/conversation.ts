/** The conversation with one buyer, both ways: what the buyer wrote and what the owner sent (pasted or forwarded, from WhatsApp or email).
 *  From it the app knows whose turn it is, where the deal stands and how interested the buyer is. Everything is rules with a stated reason:
 *   - signals: the buyer's own words (asks for a proforma +3, finds the price too high -2, says "later" -2, found another supplier -4, ...);
 *   - deal stage: asking, quoted, negotiating, sample, ready to order, paused, lost, won; each change says which message caused it;
 *   - a buyer who asks to stop is marked "do not contact" at once.
 *  The keyword lists cover English, Indonesian, Arabic, French, Turkish and German phrasing. They will miss some wording; with a reader model connected,
 *  leads/read.ts adds signals from the same fixed list for any language, marked "(read by the model)". Every signal is shown with its reason so a wrong one is easy to spot. */
import type { BuyerProfile, Store } from "../types";
import { scoreIntent } from "../agents/customer";
import { audit } from "../store";

export interface ThreadMsg { t: string; from: "buyer" | "owner"; text: string; channel?: string; ref?: string; lang?: string; en?: string }
export interface Signal { t: string; id: string; pts: number; why: string }
export type DealStage = "asking" | "quoted" | "negotiating" | "sample" | "ready" | "paused" | "lost" | "won";
export interface Deal { stage: DealStage; why: string; t: string; until?: string }

export const THREAD_MAX = 300, TEXT_MAX = 2000, SIGNAL_DAYS = 45, PAUSE_DAYS = 30;
const W = (words: string[]) => new RegExp(`(?:^|[^\\p{L}])(?:${words.join("|")})(?=$|[^\\p{L}])`, "iu");   // whole words, any script
const ANY = (words: string[]) => new RegExp(words.join("|"), "iu");                                         // scripts without spaces between word parts

type Effect = "ready" | "sample" | "negotiating" | "paused" | "lost" | "stop";
interface Rule { id: string; pts: number; why: string; effect?: Effect; re: RegExp[] }
export const RULES: Rule[] = [
  { id: "stop", pts: -5, why: "asks not to be contacted", effect: "stop", re: [W(["unsubscribe", "stop (?:messaging|contacting|sending)", "do not (?:contact|message|write)", "don't (?:contact|message|write)", "remove me", "jangan (?:hubungi|kirim)", "ne (?:plus )?(?:me )?contactez", "arrêtez", "rahatsız etmeyin", "nicht mehr kontaktieren"]), ANY(["لا تراسل", "توقف عن"])] },
  { id: "other_supplier", pts: -4, why: "found or has another supplier", effect: "lost", re: [W(["another supplier", "other supplier", "already (?:bought|ordered|purchased)", "found a supplier", "have a supplier", "supplier lain", "autre fournisseur", "başka (?:bir )?tedarikçi", "anderen lieferanten"]), ANY(["مورد آخر", "اشترينا"])] },
  { id: "not_interested", pts: -4, why: "says not interested", effect: "lost", re: [W(["not interested", "no longer (?:interested|need)", "(?:we )?(?:do not|don't) need", "cancel(?:led)? (?:the )?order", "tidak tertarik", "tidak jadi", "pas intéressé", "ilgilenmiyoruz", "kein interesse"]), ANY(["غير مهتم", "لا نحتاج", "لسنا مهتمين"])] },
  { id: "later", pts: -2, why: "says later / not now", effect: "paused", re: [W(["later", "next month", "next year", "not now", "not at the moment", "postpone", "on hold", "after (?:ramadan|eid|the holidays?)", "nanti", "bulan depan", "plus tard", "le mois prochain", "daha sonra", "sonra yazarım", "sonra dönerim", "şimdilik değil", "gelecek ay", "später", "nächsten monat"]), ANY(["لاحقا", "لاحقاً", "الشهر القادم", "بعد رمضان", "بعد العيد", "حاليا ما", "حالياً ما", "حاليا لا", "مو الحين", "وقت ما أريد"])] },
  { id: "too_expensive", pts: -2, why: "finds the price too high", effect: "negotiating", re: [W(["too (?:high|expensive)", "expensive", "cheaper", "lower (?:the )?price", "better price", "best price", "discount", "reduce (?:the )?price", "price (?:is )?(?:very |too |so )?high", "high price", "mahal", "diskon", "trop cher", "moins cher", "remise", "pahalı", "indirim", "çok yüksek", "yüksek fiyat", "fiyat(?:ınız|lar|larınız)? (?:çok )?yüksek", "fiyat konusunda yardımcı", "zu teuer", "rabatt"]), ANY(["غالي", "غالية", "مرتفع", "خصم", "أرخص", "ارخص", "السعر عالي"])] },
  { id: "proforma", pts: 3, why: "asks for a proforma, invoice or bank details", effect: "ready", re: [W(["proforma", "pro forma", "pi", "invoice", "bank details", "account details", "rekening", "facture", "fatura", "rechnung", "bankverbindung"]), ANY(["فاتورة", "بروفورما", "الحساب البنكي"])] },
  { id: "confirm", pts: 3, why: "confirms or wants to place the order", effect: "ready", re: [W(["we confirm", "confirmed", "let's proceed", "lets proceed", "go ahead", "place (?:an|the|our) order", "we will order", "we want to order", "jadi pesan", "kami pesan", "nous confirmons", "on confirme", "onaylıyoruz", "sipariş vermek", "wir bestätigen", "bestellen"]), ANY(["نؤكد", "موافقون", "نريد الطلب", "نطلب"])] },
  { id: "sample", pts: 2, why: "asks for a sample or trial order", effect: "sample", re: [W(["samples?", "trial order", "contoh", "sampel", "échantillons?", "numune\\p{L}*", "nunune\\p{L}*", "deneme amaçlı", "muster", "probe"]), ANY(["عينة", "عينات"])] },
  { id: "payment", pts: 2, why: "talks about payment terms", effect: "negotiating", re: [W(["deposit", "down payment", "dp", "tt", "l/?c", "letter of credit", "payment terms?", "pembayaran", "acompte", "paiement", "ödeme", "peşinat", "anzahlung", "zahlung"]), ANY(["دفعة", "الدفع", "طريقة الدفع"])] },
  { id: "timing", pts: 2, why: "asks about lead time or shipping date", re: [W(["lead time", "when (?:can|could|will) you (?:ship|load|deliver|send)", "shipment date", "shipping date", "eta", "etd", "how (?:long|soon)", "kapan (?:kirim|bisa)", "délai", "quand", "ne zaman", "teslim", "lieferzeit", "wann"]), ANY(["متى", "موعد الشحن", "مدة"])] },
  { id: "specs", pts: 1, why: "asks for specifications or documents", re: [W(["specs?", "specifications?", "coa", "msds", "sds", "certificates?", "test report", "analysis", "spesifikasi", "sertifikat", "spécifications?", "certificat", "spesifikasyon", "sertifika", "zertifikat"]), ANY(["مواصفات", "شهادة", "تحليل"])] },
  { id: "lowball", pts: -1, why: "says he buys cheaper elsewhere (ask origin, ash, burn time, size and a photo before answering on price)", effect: "negotiating", re: [
    /(?:al[ıi]yoru[mz]|al[ıi]yoz|ald[ıi]k|ald[ıi]m)\b[^\n]{0,40}?[0-9٠-٩]|[0-9٠-٩][^\n]{0,30}?(?:al[ıi]yoru[mz]|ald[ıi]m|ald[ıi]k)\b/iu,
    /\b(?:we|i)\s+(?:buy|get|pay|purchase|bought|got)\b[^\n.]{0,40}?\d|\b(?:another|other|local)\s+(?:supplier|seller|trader)\b[^\n.]{0,40}?\d|\boffer(?:ed)?\s+(?:us\s+)?(?:at|for)\s+\$?\d/iu,
    /(?:يحسبلي|بشتري|نشتري|ناخذ|عم ياخد|اشتري)[^\n]{0,50}?[0-9٠-٩]/u] },
  { id: "trust", pts: 1, why: "asks who you are or whether you are reliable", re: [W(["are you a (?:turkish |real |registered )?company", "t[üu]rk firmas[ıi] ?m[ıi]s[ıi]n[ıi]z", "firmas[ıi]m[ıi]s[ıi]n[ıi]z", "güvenirlik", "güvenilir", "tedirgin\\p{L}*", "have you (?:sold|exported|shipped)\\b[^?]{0,40}before", "references?", "çalıştığınız firma", "company (?:registration|profile)", "perusahaan resmi"]), ANY(["هل أنتم شركة", "مضمون", "موثوق"])] },
  { id: "landed", pts: 1, why: "asks for a delivered (CIF/CFR) price or what FOB changes", re: [W(["cif", "cfr", "c&f", "delivered price", "landed (?:cost|price)", "door to door", "fob versen", "teslim fiyat\\p{L}*"]), ANY(["واصل", "لحد مستودعي", "مع الشحن"])] },
  { id: "quality", pts: 1, why: "asks about quality (ash, burn time, grade differences, appearance)", re: [W(["ash", "burn(?:ing)? time", "how (?:many|long) hours", "kül\\p{L}*", "yanma süresi", "kararma\\p{L}*", "farklar\\p{L}*", "farkları", "kalite\\p{L}* aras\\p{L}*", "difference between", "kalite fark\\p{L}*", "fixed carbon", "sabit karbon", "moisture", "\\bnem\\b", "analiz raporu", "kadar yanar", "uzun yanar", "smoke", "duman", "odou?r", "koku"]), ANY(["رماد", "مدة الاحتراق", "دخان", "ريحة", "رائحة"])] },
  { id: "will_reply", pts: 0, why: "says they will get back to you", re: [W(["i will let you know", "will let you know", "will get back", "i'll get back", "will inform you", "will contact you", "someone from our office (?:will )?contact", "bilgi verece\\p{L}+", "haber verece\\p{L}+", "dönüş yapar\\p{L}*", "dönüş yapaca\\p{L}+", "ortağımla görüş\\p{L}*", "haberleşiriz", "nanti (?:saya )?kabari"]), ANY(["سأتواصل", "راح ارد", "بخبرك", "سأتوصل بكم", "رح خبرك"])] },
  { id: "price", pts: 1, why: "asks for a price or offer", re: [W(["price", "prices", "quotation", "quote", "offer", "how much", "harga", "penawaran", "prix", "devis", "offre", "fiyat", "teklif", "preis", "angebot"]), ANY(["سعر", "الأسعار", "الاسعار", "عرض سعر", "كم السعر", "بكم السعر", "كم سعر", "بكم الطن", "كم الطن", "كم التكلفة", "شو الكلفة"])] },
];
/** What one buyer message says, by the rules above. A stronger rule hides a weaker one of the same kind (a "price" question inside "best price" counts once, as negotiation). */
export function signalsOf(text: string): Rule[] {
  const hit = RULES.filter((r) => r.re.some((re) => re.test(text)));
  return hit.filter((r) => !(r.id === "price" && hit.some((h) => h.id === "too_expensive")));
}

/** Signals that say the buyer still wants something from us. */
export const ASKING = ["price", "too_expensive", "proforma", "confirm", "sample", "payment", "timing", "specs", "lowball", "landed", "quality"];
const CLOSING = ["other_supplier", "not_interested"];
/** "Thank you for the offer" is not asking for one. */
const THANKS = /(?:thank(?:s| you)|teşekkür\p{L}*|danke|merci|gracias|obrigad\p{L}|dank|terima kasih|شكرا?ً?)[^.!?\n]{0,30}(?:offer|quote|quotation|price|teklif\p{L}*|fiyat\p{L}*|angebot|preis|offre|prix|devis|oferta|precio|penawaran|harga|عرض|السعر)/iu;
/** "I already buy from Indonesia at 1150, what is your price?" is a live buyer, and a proven one, not a lost one: when a message turns us down and
 *  asks for something in the same breath, the asking wins. The reader model decides when it read the message (it understands which of the two it is);
 *  without it the keyword rules do. "Stop contacting me" always counts. */
export function settle<T extends { id: string }>(hits: T[], text = "", modelIds?: string[]): T[] {
  if (hits.some((h) => h.id === "stop")) return hits;
  if (modelIds && !modelIds.includes("later")) hits = hits.filter((h) => h.id !== "later");               // "nanti", "sonra", "later" are everyday words: with a model reading the message, it decides whether he postpones
  const asks = modelIds ? modelIds.some((id) => ASKING.includes(id)) || !modelIds.some((id) => CLOSING.includes(id)) : hits.some((h) => ASKING.includes(h.id) && !(h.id === "price" && THANKS.test(text)));
  return asks && hits.some((h) => ASKING.includes(h.id)) ? hits.filter((h) => !CLOSING.includes(h.id)) : hits;
}

const ORDER: DealStage[] = ["asking", "quoted", "negotiating", "sample", "ready"];
/** The stage after a buyer message. Stop and lost win; then ready, sample, negotiating, paused. A later stage is never moved back by a weaker signal. */
export function nextStage(cur: DealStage, effects: Effect[]): DealStage {
  if (effects.includes("stop") || effects.includes("lost")) return "lost";
  for (const e of ["ready", "sample", "negotiating"] as const) if (effects.includes(e)) return ORDER.indexOf(e) > ORDER.indexOf(cur) || cur === "paused" || cur === "lost" ? e : cur;
  if (effects.includes("paused")) return "paused";
  return cur === "paused" || cur === "lost" ? "asking" : cur;            // the buyer writes again after a pause or a "no": the conversation is open again
}
export const dealOf = (b: BuyerProfile): Deal => b.deal ?? { stage: b.stage === "won" || b.stage === "repeat" ? "won" : b.stage === "lost" ? "lost" : b.stage === "quoted" ? "quoted" : "asking", why: "from the buyer's history", t: b.lastSeen };
export const STAGE_LABEL: Record<DealStage, string> = { asking: "asking", quoted: "quoted", negotiating: "negotiating", sample: "sample", ready: "ready to order", paused: "paused", lost: "lost", won: "won" };

/** Whose turn: "you" when the buyer wrote last, "buyer" when you did, null when there is no conversation yet. */
export function turn(b: BuyerProfile): "you" | "buyer" | null { const m = b.thread?.at(-1); return !m ? null : m.from === "buyer" ? "you" : "buyer"; }
export const hoursSince = (t: string, now = Date.now()) => Math.max(0, Math.round((now - new Date(t).getTime()) / 3600000));

function push(b: BuyerProfile, m: ThreadMsg) { (b.thread ??= []).push({ ...m, text: m.text.slice(0, TEXT_MAX) }); if (b.thread.length > THREAD_MAX) b.thread.splice(0, b.thread.length - THREAD_MAX); }

/** Re-scores intent from the latest inquiry plus the buyer's recent signals. */
export function rescore(s: Store, b: BuyerProfile) {
  const lastInq = [...b.timeline].reverse().find((x) => x.type === "inquiry" && x.ref);
  const r = scoreIntent(b, s.inquiries.find((i) => i.id === lastInq?.ref));
  b.intent = { level: r.level, score: r.score, reasons: r.reasons };
  b.interest = interestOf(s, b);
}

/** A message from the buyer. Returns the signals found and the stage change, if any. */
export function addBuyerMessage(s: Store, b: BuyerProfile, text: string, o: { ref?: string; channel?: string; t?: string; model?: { lang?: string; english?: string; signalIds: string[] } } = {}) {
  const t = o.t ?? new Date().toISOString(); push(b, { t, from: "buyer", text, channel: o.channel, ref: o.ref, ...(o.model?.lang ? { lang: o.model.lang } : {}), ...(o.model?.english ? { en: o.model.english.slice(0, TEXT_MAX) } : {}) });
  const ruled = signalsOf(text);
  const byModel = RULES.filter((r) => o.model?.signalIds.includes(r.id) && !ruled.some((h) => h.id === r.id)).map((r) => ({ ...r, why: `${r.why} (read by the model)` }));
  const hits = settle([...ruled, ...byModel], text, o.model?.signalIds).filter((r, _i, all) => !(r.id === "price" && all.some((h) => h.id === "too_expensive")));
  if (hits.some((h) => ASKING.includes(h.id)) && !hits.some((h) => CLOSING.includes(h.id))) b.signals = (b.signals ?? []).filter((x) => !CLOSING.includes(x.id));   // he came back asking: the earlier "no" no longer counts
  b.signals = [...(b.signals ?? []).filter((x) => !hits.some((h) => h.id === x.id)), ...hits.map((h) => ({ t, id: h.id, pts: h.pts, why: h.why }))];   // the latest instance of each signal counts
  const before = dealOf(b), stage = nextStage(before.stage, hits.map((h) => h.effect).filter(Boolean) as Effect[]);
  if (stage !== before.stage) { const why = hits.find((h) => h.effect)?.why ?? "the buyer wrote again"; b.deal = { stage, why: `buyer ${why}`, t, ...(stage === "paused" ? { until: new Date(Date.parse(t) + PAUSE_DAYS * 86400000).toISOString().slice(0, 10) } : {}) }; }
  if (hits.some((h) => h.effect === "stop") && !b.doNotContact) { b.doNotContact = true; audit(s, "Customer memory", "buyer.do_not_contact", `${b.code ?? b.id} asked not to be contacted; follow-ups stopped`); }
  if (b.stage === "new") b.stage = "engaged";
  rescore(s, b);
  return { signals: hits.map((h) => `${h.pts > 0 ? "+" : ""}${h.pts} ${h.why}`), stage: stage !== before.stage ? { from: before.stage, to: stage } : null, stopped: hits.some((h) => h.effect === "stop") };
}

const QUOTE_WORDS = W(["usd", "us\\$", "per (?:ton|mt|tonne)", "/ ?mt", "/ ?ton", "fob", "cif", "cfr", "price", "harga", "prix", "fiyat", "preis"]);
/** A message with a price or terms moves an "asking" conversation to "quoted". */
export function ownerMoves(b: BuyerProfile, text: string, t: string) { const d = dealOf(b); if (d.stage === "asking" && QUOTE_WORDS.test(text) && /\d/.test(text)) b.deal = { stage: "quoted", why: "you sent a price or terms", t }; }
/** A message the owner sent. A message with a price or terms moves an "asking" conversation to "quoted". */
export function addOwnerMessage(s: Store, b: BuyerProfile, text: string, o: { channel?: string; t?: string } = {}) {
  const t = o.t ?? new Date().toISOString(); push(b, { t, from: "owner", text, channel: o.channel });
  b.timeline.push({ t, type: "sent", note: `you sent: ${text.replace(/\s+/g, " ").slice(0, 160)}${text.length > 160 ? "..." : ""}` }); if (b.timeline.length > 100) b.timeline.shift();
  ownerMoves(b, text, t);
  audit(s, "owner", "buyer.sent", `${b.code ?? b.id}: message logged (${text.length} characters)`);
  syncLeads(s);
}

/** One line for lists and Telegram: stage, whose turn and for how long, buying interest and follow-up urgency. */
export function statusLine(b: BuyerProfile, now = Date.now()) {
  const d = dealOf(b), tn = turn(b), last = b.thread?.at(-1), h = last ? hoursSince(last.t, now) : 0;
  const ago = h < 48 ? `${h} h` : `${Math.round(h / 24)} days`, lv = b.interest?.level ?? "none", u = urgencyOf(b, lv, now);
  return `${STAGE_LABEL[d.stage]}${d.stage === "paused" && d.until ? ` until ${d.until}` : ""} · ${tn === "you" ? `your turn (buyer wrote ${ago} ago)` : tn === "buyer" ? `waiting for the buyer (you wrote ${ago} ago)` : "no messages logged yet"} · interest ${lv} · follow-up ${u.urgency}`;
}

/** Buyers who wrote last and have not had an answer, oldest first. */
export function awaitingOwner(s: Store, now = Date.now()) {
  return Object.values(s.buyers ?? {}).filter((b) => turn(b) === "you" && dealOf(b).stage !== "lost").map((b) => ({ buyer: b, hours: hoursSince(b.thread!.at(-1)!.t, now) })).sort((a, b) => b.hours - a.hours);
}

export { countryOf } from "../contacts";
import { interestOf, urgencyOf } from "./interest";
import { syncLeads } from "../agents/registry";

/** A draft that still has [BLANKS] (price, date, ...) cannot be logged as sent: what went to the buyer had those filled in. */
export const BLANK = /\[[A-Z][A-Z0-9 /_-]{2,}\]/;
export const blanksIn = (t: string) => [...new Set(t.match(new RegExp(BLANK.source, "g")) ?? [])];
