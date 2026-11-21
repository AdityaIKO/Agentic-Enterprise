/** Pre-filled opener messages. A Meta ad or the website form fills in the buyer's first message; the buyer only presses send.
 *  So the opener tells us where the lead came from and, for an ad, which product the ad showed. It is not the buyer's own words:
 *  - an ad opener implies the ad's product ("shisha" ad: coconut shisha), unless the buyer names another product;
 *  - a website form that lists every product ("coconut shell, hardwood and sawdust") does not mean the buyer wants all three, so the list is ignored;
 *  - blanks the buyer left ("Destination country: ___") are ignored.
 *  The defaults below are the openers seen so far. The owner adds new ones (a new campaign, a changed form) on the Settings page. */
import type { Category } from "../types";

export type OpenerSource = "meta-ad" | "web-form" | "other";
export interface Opener { id: string; label: string; source: OpenerSource; phrase: string; product?: Category | null; bbq?: boolean; listsProducts?: boolean; custom?: boolean }

export const DEFAULT_OPENERS: Opener[] = [
  { id: "ar-shisha", label: "Meta ad, Arabic, shisha charcoal", source: "meta-ad", phrase: "أرغب بمعرفة المزيد عن فحم الشيشة", product: "coconut" },
  { id: "ar-bbq", label: "Meta ad, Arabic, BBQ charcoal", source: "meta-ad", phrase: "أرغب بمعرفة المزيد عن فحم الشواء", bbq: true },
  { id: "tr-coconut", label: "Meta ad, Turkish, coconut charcoal", source: "meta-ad", phrase: "hindistan cevizi kömürünüz hakkında bilgi almak istiyorum", product: "coconut" },
  { id: "tr-nargile", label: "Meta ad, Turkish, shisha charcoal", source: "meta-ad", phrase: "nargile kömürünüz hakkında bilgi almak istiyorum", product: "coconut" },
  { id: "tr-general", label: "Meta ad, Turkish, general (product unknown)", source: "meta-ad", phrase: "bunun hakkında daha" },
  { id: "web-list", label: "Website quote form, all products listed", source: "web-form", phrase: "request a quotation for coconut shell, hardwood and sawdust charcoal", listsProducts: true },
  { id: "web-slash", label: "Website quote form, all products listed", source: "web-form", phrase: "a quotation for coconut / hardwood / sawdust charcoal", listsProducts: true },
  { id: "web-name", label: "Website quote form, name and destination", source: "web-form", phrase: "i'd like a quotation" },
];

const norm = (t: string) => t.toLocaleLowerCase("tr").replace(/[’‘`´]/g, "'").replace(/[ًٌٍَُِّْ]/g, "").replace(/\s+/g, " ").trim();
const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const words = (phrase: string) => norm(phrase).split(/[\s,.!?;:،؟]+/u).filter(Boolean);      // punctuation in a pasted opener is not required to match
const fuzzy = (phrase: string) => new RegExp(words(phrase).map(esc).join("[\\s,.!?;:،؟]*"), "iu");
/** The same phrase as a pattern over the original text: any case, Turkish dotted and dotless i, any apostrophe. */
const loose = (phrase: string) => new RegExp(words(phrase).map((w) => [...w].map((ch) => (ch === "i" || ch === "ı" ? "[iıİI]" : ch === "'" ? "['’‘`´]" : esc(ch))).join("")).join("[\\s,.!?;:،؟]*"), "iu");

/** Finds the opener in a message. rest = the message without the template's fixed text, list of products and blanks: what the buyer added. */
export function readOpener(text: string, extra: Opener[] = []): { opener: Opener | null; rest: string } {
  const n = norm(text);
  const all = [...extra, ...DEFAULT_OPENERS];                           // the owner's own templates win over the defaults
  let opener = all.find((o) => o.phrase.trim().length >= 6 && fuzzy(o.phrase).test(n)) ?? null;
  // a preview cut off with "..." ("Merhaba! İthalatçıyım, hindistan c... istiyorum"): the words before the cut must run into the start of an opener
  const cut = n.match(/^(.*?)(?:\.{3}|…)/u)?.[1];
  if (!opener && cut) {
    const frag = words(cut).join(" ");
    opener = all.find((o) => { const ph = words(o.phrase).join(" "); for (let k = Math.min(frag.length, ph.length); k >= 10; k--) if (ph.startsWith(frag.slice(frag.length - k))) return true; return false; }) ?? null;
    if (opener) return { opener, rest: text.replace(/^[\s\S]*?(?:\.{3}|…)\s*\p{L}*/u, " ").trim() };
  }
  let rest = text;
  if (opener) {
    rest = rest.replace(loose(opener.phrase), " ");
    if (opener.listsProducts) rest = rest.replace(/coconut(?: shell)?\s*(?:,|\/)\s*hardwood\s*(?:and|,|\/)\s*sawdust(?: charcoal)?/giu, " ");
  }
  rest = rest.replace(/[A-Za-z ]{3,30}:\s*_{2,}\.?/gu, " ").replace(/_{2,}/g, " ").replace(/[ \t]+/g, " ").trim();
  return { opener, rest };
}

/** Owner-entered opener: the exact pre-filled text from the ad or form, a label, and the product the ad shows (or none). */
export function makeOpener(phrase: string, label: string, product: Category | null | "bbq", source: OpenerSource): Opener | string {
  const p = phrase.trim();
  if (p.length < 10 || p.length > 400) return "Paste the pre-filled text exactly, 10 to 400 characters.";
  if (!label.trim()) return "Give it a short name, for example the campaign.";
  return { id: `own-${Date.now().toString(36)}`, label: label.trim().slice(0, 80), source, phrase: p, ...(product === "bbq" ? { bbq: true } : { product }), custom: true };
}
