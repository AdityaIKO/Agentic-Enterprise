/** The automatic first reply on WhatsApp: the one message KCMAS sends without asking the owner each time.
 *  Why automatic: a reply inside 24 hours to a buyer who came from a Click-to-WhatsApp ad opens Meta's free entry window, and buyers who wait
 *  go cold. Always in the buyer's own language, never in another one:
 *   1. the buyer's language is read by rules (lang.ts), then the model's reading, then the phone's country;
 *   2. the owner's approved wording for that language is used if there is one;
 *   3. otherwise the approved English wording is translated by the writer model, read back into English by the reviewer, and both must pass
 *      the same checks. The translation is saved on Settings, marked "translated automatically", for the owner to check;
 *   4. if the language cannot be told, or the translation fails a check, no reply is sent in a different language: the owner is told instead.
 *  It can never commit to anything: no digits and no currency (so no price, quantity, date or lead time), no guarantees, discounts or free
 *  samples; once per buyer; only to a new buyer with no message from the owner yet; never to a buyer who asked not to be contacted;
 *  off until the owner switches it on; only when sending is configured (whatsapp.ts). */
import type { BuyerProfile, Store } from "../types";
import { canSend } from "../whatsapp";
import { aiJson, obj, str, aiConfig, type AiConfig, type Transport } from "../ai/gateway";
import { detectLang, buyerLang, LANG_NAME } from "./lang";
import { withBrief } from "../agents/briefs";

export interface GreetVariant { lang: string; label: string; text: string; auto?: boolean }
export interface GreetSettings { on: boolean; variants: GreetVariant[]; approvedAt?: string }

export const CALL_LINE: Record<string, string> = {
  en: "We handle enquiries by message only, so we can answer you clearly in your language. Text or voice notes are welcome.",
  ar: "نتعامل مع الاستفسارات عبر الرسائل فقط حتى نجيبك بوضوح وبلغتك. يسعدنا استلام رسائل نصية أو صوتية.",
  tr: "Size kendi dilinizde net cevap verebilmek için talepleri yalnızca mesajla yanıtlıyoruz. Yazılı mesaj veya sesli mesaj gönderebilirsiniz.",
};
export const DEFAULT_GREETINGS: GreetVariant[] = [
  { lang: "en", label: "English", text: `Hello, thank you for contacting Kraka Coal Indonesia. We have received your message and will reply shortly with product details. To prepare the right offer for you, could you tell us which product you need, the quantity, and your destination port? ${CALL_LINE.en}` },
  { lang: "ar", label: "Arabic", text: `مرحباً، شكراً لتواصلك مع كراكا كول إندونيسيا. استلمنا رسالتك وسنرد عليك قريباً بتفاصيل المنتج. لنجهز لك العرض المناسب، هل يمكنك إخبارنا بالمنتج الذي تحتاجه والكمية وميناء الوصول؟ ${CALL_LINE.ar}` },
  { lang: "tr", label: "Turkish", text: `Merhaba, Kraka Coal Indonesia ile iletişime geçtiğiniz için teşekkür ederiz. Mesajınızı aldık, kısa süre içinde ürün detaylarıyla size dönüş yapacağız. Size doğru teklifi hazırlayabilmemiz için hangi ürünü, ne kadar miktarda ve hangi varış limanına istediğinizi yazabilir misiniz? ${CALL_LINE.tr}` },
];
export const greetSettings = (s: Store): GreetSettings => s.settings.waGreet ?? { on: false, variants: DEFAULT_GREETINGS };

/** A wording may hold no number, price or promise. Returns the reason it is refused, or null. */
export function checkGreeting(text: string): string | null {
  const t = text.trim();
  if (t.length < 20) return "Too short.";
  if (t.length > 900) return "Too long for a first reply (900 characters at most).";
  if (/[0-9٠-٩۰-۹०-९]/.test(t)) return "No digits: a first reply may not state a price, quantity, date or lead time.";
  if (/[$€£¥₹]/.test(t) || /(?<!\p{L})(usd|idr|rp|eur|euro|euros|dollar|dollars|dolar|dólar|dólares|lira|tl|sar|aed|riyal|dirham|rupiah|دولار|ريال|درهم|يورو)(?!\p{L})/iu.test(t)) return "No currency: prices come from you, not the automatic reply.";
  if (/(guarantee|garanti|ضمان|certified|sertifika|free sample|gratis|discount|indirim|خصم|best price|lowest price|en iyi fiyat|أفضل سعر|cheapest)/i.test(t)) return "No promises or offers (guarantees, certificates, discounts, free samples): those are your decisions.";
  return null;
}

/** The approved wording for a language code, if there is one and it passes the checks. */
export const variantFor = (g: GreetSettings, code: string) => g.variants.find((v) => v.lang === code && !checkGreeting(v.text));

/** The approved English wording translated into another language, checked twice (the result, and its reading back into English). */
export async function translateGreeting(g: GreetSettings, code: string, o: { cfg?: AiConfig | null; transport?: Transport } = {}): Promise<{ ok: true; variant: GreetVariant } | { ok: false; why: string }> {
  const base = variantFor(g, "en"); if (!base) return { ok: false, why: "there is no approved English wording to translate" };
  return translateText(base.text, code, o);
}
/** The "message only" line for a buyer who tried to call, in their language: the approved line, or a checked translation of the English one. */
export async function callLine(code: string, o: { cfg?: AiConfig | null; transport?: Transport } = {}): Promise<{ ok: true; text: string } | { ok: false; why: string }> {
  if (CALL_LINE[code]) return { ok: true, text: CALL_LINE[code] };
  const r = await translateText(CALL_LINE.en, code, o); return r.ok ? { ok: true, text: r.variant.text } : r;
}
export async function translateText(baseText: string, code: string, o: { cfg?: AiConfig | null; transport?: Transport } = {}): Promise<{ ok: true; variant: GreetVariant } | { ok: false; why: string }> {
  const base = { text: baseText };
  const cfg = o.cfg === undefined ? aiConfig() : o.cfg; if (!cfg) return { ok: false, why: `there is no approved ${LANG_NAME[code] ?? code} wording and no model to translate it` };
  const name = LANG_NAME[code] ?? code;
  const t = await aiJson<{ text: string } | null>("wa.greet.translate", { role: "writer", cfg, transport: o.transport, fallback: null, validate: (x) => obj<{ text: string }>({ text: str(1200) })(x),
    system: withBrief("Reply assistant", `Translate the seller's WhatsApp message into ${name}, as a native speaker would write it to a business buyer. Keep the meaning exactly, sentence by sentence. Add nothing: no numbers, prices, currencies, promises, discounts, guarantees or certificates. Keep the company name "Kraka Coal Indonesia" in Latin letters. Return JSON only: {"text": the translation}.`),
    user: base.text });
  if (!t.value) return { ok: false, why: `the translation into ${name} failed${t.error ? ` (${t.error})` : ""}` };
  const text = t.value.text.trim(), bad = checkGreeting(text); if (bad) return { ok: false, why: `the ${name} translation failed a check: ${bad}` };
  const got = detectLang(text); if (got !== "und" && got !== code) return { ok: false, why: `the translation came out in ${LANG_NAME[got] ?? got}, not ${name}` };
  const back = await aiJson<{ text: string } | null>("wa.greet.backtranslate", { role: "reviewer", cfg, transport: o.transport, fallback: null, validate: (x) => obj<{ text: string }>({ text: str(1500) })(x),
    system: withBrief("Reply assistant", 'Translate this WhatsApp message into plain English, word for word in meaning. Return JSON only: {"text": the English}.'), user: text });
  if (!back.value) return { ok: false, why: "the check of the translation failed" };
  const bad2 = checkGreeting(back.value.text); if (bad2) return { ok: false, why: `read back into English, the ${name} translation says something it may not: ${bad2}` };
  return { ok: true, variant: { lang: code, label: name, text, auto: true } };
}

export type GreetPlan = { send: true; variant: GreetVariant; lang: string } | { send: "translate"; lang: string } | { send: false; why: string };
/** Whether this buyer gets the automatic first reply now, and in which wording. */
export function greetingFor(s: Store, b: BuyerProfile, hint: { lang?: string; text?: string }): GreetPlan {
  const g = greetSettings(s);
  if (!g.on) return { send: false, why: "the automatic first reply is off (Settings)" };
  if (!canSend()) return { send: false, why: "sending is not set up (WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID)" };
  if (b.greetedAt) return { send: false, why: "already greeted" };
  if (b.doNotContact) return { send: false, why: "the buyer asked not to be contacted" };
  if ((b.thread ?? []).some((m) => m.from === "owner")) return { send: false, why: "you already wrote to this buyer" };
  const texts = (b.thread ?? []).filter((m) => m.from === "buyer").map((m) => m.text).concat(hint.text ? [hint.text] : []);
  let lang = buyerLang(texts, hint.lang, b.country);
  if (lang === "und" && /^[\p{Script=Latin}\s\p{P}\p{N}]+$/u.test(texts.join(" ")) && texts.join(" ").trim()) lang = "en";   // a short Latin-letter hello: English is the safe reading
  if (lang === "und") return { send: false, why: "the buyer's language could not be told, so no reply in a possibly wrong language" };
  const v = variantFor(g, lang); if (v) return { send: true, variant: v, lang };
  return { send: "translate", lang };
}
