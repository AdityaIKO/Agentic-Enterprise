/** The words of the content studio, pure: opening lines, facts and captions in eight languages.
 *  Rules: a real question a buyer asks or a number from the spec sheet, never a slogan. No exclamation marks, no emoji, no superlatives, no prices.
 *  Every number comes from the stored product spec; every other statement is one of the verified claims (tested batches, FOB, full containers). */
import type { Category, Product } from "../types";
import { PACKS_FOR_REVIEW as PACKS, SITE, type LangId, type Platform } from "../agents/content";
import type { AngleId, ShotType } from "./types";

export type HookId = "ash" | "burn" | "ashMax" | "burnMax" | "long" | "from" | "one" | "inside" | "tested" | "report" | "moq" | "port";
type From = "coconut" | "sawdust" | "hardwood";
interface Words {
  hook: Record<Exclude<HookId, "from">, string> & { from: Record<From, string> };
  ash: string; burn: string; energy: string; size: string; length: string; hours: string;      // labels under a number, and the unit
  moq: [string, string]; port: [string, string]; lab: [string, string];                        // a statement and its small line
  ask: string; reply: string;
  c: { lab: string; terms: string; send: string };                                              // caption sentences
}
export const WORDS: Record<LangId, Words> = {
  en: { hook: { ash: "How much ash is left?", burn: "How long does it burn?", ashMax: "{n}% ash or less", burnMax: "Burns for up to {n} hours", long: "Up to {n} cm long", one: "Start with one container", inside: "What does one container look like?", tested: "Tested in a lab before it ships", report: "What is in the lab report?", moq: "What is the minimum order?", port: "Where does it ship from?",
      from: { coconut: "From coconut shell to charcoal", sawdust: "From sawdust to charcoal", hardwood: "From hardwood to charcoal" } },
    ash: "ash", burn: "burn time", energy: "kcal per kg", size: "piece size", length: "length", hours: "h", moq: ["1 container", "minimum order"], port: ["Central Java", "FOB, Indonesia"], lab: ["Lab tested", "every batch"], ask: "Ask for a price", reply: "Reply with your port for a price",
    c: { lab: "Every batch is tested in a lab before it ships.", terms: "KrakaCoal loads full containers in Central Java, Indonesia, FOB. The minimum order is one container.", send: "Send us the product, the quantity and your port, and we send you a quotation:" } },
  id: { hook: { ash: "Seberapa banyak abunya?", burn: "Berapa lama menyala?", ashMax: "Abu paling banyak {n}%", burnMax: "Menyala hingga {n} jam", long: "Panjang hingga {n} cm", one: "Mulai dari satu kontainer", inside: "Seperti apa isi satu kontainer?", tested: "Diuji di lab sebelum dikirim", report: "Apa isi laporan lab?", moq: "Berapa pesanan minimum?", port: "Dikirim dari mana?",
      from: { coconut: "Dari batok kelapa menjadi arang", sawdust: "Dari serbuk gergaji menjadi arang", hardwood: "Dari kayu keras menjadi arang" } },
    ash: "abu", burn: "lama bakar", energy: "kcal per kg", size: "ukuran potongan", length: "panjang", hours: "jam", moq: ["1 kontainer", "pesanan minimum"], port: ["Jawa Tengah", "FOB, Indonesia"], lab: ["Uji lab", "setiap batch"], ask: "Minta penawaran", reply: "Balas dengan pelabuhan Anda untuk harga",
    c: { lab: "Setiap batch diuji di laboratorium sebelum dikirim.", terms: "KrakaCoal memuat kontainer penuh di Jawa Tengah, Indonesia, FOB. Pesanan minimum satu kontainer.", send: "Kirim produk, jumlah, dan pelabuhan tujuan Anda, kami kirim penawarannya:" } },
  ar: { hook: { ash: "كم يبقى من الرماد؟", burn: "كم يدوم الاحتراق؟", ashMax: "رماد {n}% أو أقل", burnMax: "يحترق حتى {n} ساعات", long: "بطول يصل إلى {n} سم", one: "ابدأ بحاوية واحدة", inside: "كيف تبدو حاوية واحدة؟", tested: "يُفحص في المختبر قبل الشحن", report: "ماذا يوجد في تقرير المختبر؟", moq: "ما هو الحد الأدنى للطلب؟", port: "من أين يتم الشحن؟",
      from: { coconut: "من قشرة جوز الهند إلى الفحم", sawdust: "من نشارة الخشب إلى الفحم", hardwood: "من الخشب الصلب إلى الفحم" } },
    ash: "رماد", burn: "مدة الاحتراق", energy: "كيلو كالوري لكل كغ", size: "حجم القطع", length: "الطول", hours: "ساعات", moq: ["حاوية واحدة", "الحد الأدنى للطلب"], port: ["جاوة الوسطى", "FOB، إندونيسيا"], lab: ["فحص مخبري", "لكل دفعة"], ask: "اطلب عرض سعر", reply: "أرسل لنا ميناء الوصول لتحصل على السعر",
    c: { lab: "تُفحص كل دفعة في المختبر قبل الشحن.", terms: "تحمّل KrakaCoal حاويات كاملة في جاوة الوسطى بإندونيسيا بنظام FOB. الحد الأدنى للطلب حاوية واحدة.", send: "أرسل لنا المنتج والكمية وميناء الوصول لنرسل لك عرض السعر:" } },
  tr: { hook: { ash: "Geriye ne kadar kül kalıyor?", burn: "Ne kadar süre yanıyor?", ashMax: "En fazla %{n} kül", burnMax: "{n} saate kadar yanar", long: "{n} cm'ye kadar uzunluk", one: "Tek konteynerle başlayın", inside: "Bir konteynerin içi nasıl görünür?", tested: "Sevkiyattan önce laboratuvarda test edilir", report: "Laboratuvar raporunda ne var?", moq: "Minimum sipariş ne kadar?", port: "Nereden sevk ediliyor?",
      from: { coconut: "Hindistan cevizi kabuğundan kömüre", sawdust: "Talaştan kömüre", hardwood: "Sert odundan kömüre" } },
    ash: "kül", burn: "yanma süresi", energy: "kcal / kg", size: "parça boyu", length: "uzunluk", hours: "saat", moq: ["1 konteyner", "minimum sipariş"], port: ["Orta Cava", "FOB, Endonezya"], lab: ["Laboratuvar testi", "her parti"], ask: "Teklif isteyin", reply: "Fiyat için varış limanınızı yazın",
    c: { lab: "Her parti sevkiyattan önce laboratuvarda test edilir.", terms: "KrakaCoal, Endonezya'nın Orta Cava bölgesinde tam konteyner yükler, FOB. Minimum sipariş bir konteynerdir.", send: "Ürünü, miktarı ve varış limanınızı yazın, teklifimizi gönderelim:" } },
  de: { hook: { ash: "Wie viel Asche bleibt übrig?", burn: "Wie lange brennt sie?", ashMax: "Höchstens {n}% Asche", burnMax: "Brennt bis zu {n} Stunden", long: "Bis zu {n} cm lang", one: "Ab einem Container", inside: "Wie sieht ein Container aus?", tested: "Vor dem Versand im Labor geprüft", report: "Was steht im Laborbericht?", moq: "Wie hoch ist die Mindestmenge?", port: "Von wo wird verschifft?",
      from: { coconut: "Von der Kokosschale zur Kohle", sawdust: "Vom Sägemehl zur Kohle", hardwood: "Vom Hartholz zur Kohle" } },
    ash: "Asche", burn: "Brenndauer", energy: "kcal pro kg", size: "Stückgröße", length: "Länge", hours: "h", moq: ["1 Container", "Mindestmenge"], port: ["Zentraljava", "FOB, Indonesien"], lab: ["Laborgeprüft", "jede Charge"], ask: "Angebot anfordern", reply: "Nennen Sie uns Ihren Hafen für ein Angebot",
    c: { lab: "Jede Charge wird vor dem Versand im Labor geprüft.", terms: "KrakaCoal belädt volle Container in Zentraljava, Indonesien, FOB. Die Mindestmenge ist ein Container.", send: "Nennen Sie uns Produkt, Menge und Zielhafen, dann erhalten Sie ein Angebot:" } },
  nl: { hook: { ash: "Hoeveel as blijft er over?", burn: "Hoe lang brandt het?", ashMax: "{n}% as of minder", burnMax: "Brandt tot {n} uur", long: "Tot {n} cm lang", one: "Begin met één container", inside: "Hoe ziet één container eruit?", tested: "Getest in het lab voor verzending", report: "Wat staat er in het labrapport?", moq: "Wat is de minimale bestelling?", port: "Vanwaar wordt er verscheept?",
      from: { coconut: "Van kokosschaal naar houtskool", sawdust: "Van zaagsel naar houtskool", hardwood: "Van hardhout naar houtskool" } },
    ash: "as", burn: "brandduur", energy: "kcal per kg", size: "stukgrootte", length: "lengte", hours: "uur", moq: ["1 container", "minimale bestelling"], port: ["Midden-Java", "FOB, Indonesië"], lab: ["Getest in het lab", "elke partij"], ask: "Offerte aanvragen", reply: "Stuur ons uw haven voor een prijs",
    c: { lab: "Elke partij wordt voor verzending in het lab getest.", terms: "KrakaCoal laadt volle containers in Midden-Java, Indonesië, FOB. De minimale bestelling is één container.", send: "Stuur ons het product, de hoeveelheid en uw haven, dan ontvangt u een offerte:" } },
  ko: { hook: { ash: "재는 얼마나 남을까요?", burn: "얼마나 오래 탈까요?", ashMax: "회분 {n}% 이하", burnMax: "최대 {n}시간 연소", long: "길이 최대 {n}cm", one: "컨테이너 한 대부터", inside: "컨테이너 한 대는 어떤 모습일까요?", tested: "출하 전 실험실 검사", report: "시험 성적서에는 무엇이 있을까요?", moq: "최소 주문량은 얼마인가요?", port: "어디에서 출하되나요?",
      from: { coconut: "코코넛 껍질이 숯이 되기까지", sawdust: "톱밥이 숯이 되기까지", hardwood: "경목이 숯이 되기까지" } },
    ash: "회분", burn: "연소 시간", energy: "kcal/kg", size: "조각 크기", length: "길이", hours: "시간", moq: ["컨테이너 1대", "최소 주문"], port: ["중부 자바", "FOB, 인도네시아"], lab: ["실험실 검사", "모든 배치"], ask: "견적 요청", reply: "도착 항구를 보내 주시면 견적을 드립니다",
    c: { lab: "모든 배치는 출하 전에 실험실에서 검사합니다.", terms: "KrakaCoal은 인도네시아 중부 자바에서 FOB 조건으로 컨테이너 단위로 선적합니다. 최소 주문량은 컨테이너 한 대입니다.", send: "제품, 수량, 도착 항구를 알려 주시면 견적을 보내 드립니다:" } },
  ja: { hook: { ash: "灰はどれくらい残る?", burn: "どれくらい長く燃える?", ashMax: "灰分{n}%以下", burnMax: "最長{n}時間燃焼", long: "長さ最大{n}cm", one: "コンテナ一本から", inside: "コンテナ一本分はどれくらい?", tested: "出荷前にラボで検査", report: "検査報告書の中身は?", moq: "最小注文量は?", port: "どこから出荷される?",
      from: { coconut: "ココナッツ殻が炭になるまで", sawdust: "おがくずが炭になるまで", hardwood: "硬木が炭になるまで" } },
    ash: "灰分", burn: "燃焼時間", energy: "kcal/kg", size: "サイズ", length: "長さ", hours: "時間", moq: ["1コンテナ", "最小注文"], port: ["中部ジャワ", "FOB インドネシア"], lab: ["ラボ検査済み", "全ロット"], ask: "見積もりを依頼", reply: "仕向港をお知らせください。お見積りします",
    c: { lab: "すべてのロットを出荷前にラボで検査しています。", terms: "KrakaCoalはインドネシアの中部ジャワからFOB条件でコンテナ単位で出荷します。最小注文はコンテナ一本です。", send: "製品、数量、仕向港をお知らせください。お見積りをお送りします:" } },
};

// ---------------------------------------------------------------- numbers from the stored spec
export interface Facts { ash?: string; burn?: string; energy?: string; size?: string; length?: string; ashMax?: string; burnMax?: string; lengthMax?: string }
const dash = (t: string) => t.replace(/\s*[-–]\s*/g, "–"), last = (t?: string) => t?.split("–").pop();
export function facts(p: Pick<Product, "spec">): Facts {
  const s = p.spec, one = (re: RegExp) => { const m = s.match(re)?.[1]; return m ? dash(m) : undefined; }, N = "([\\d.,]+(?:\\s*[-–]\\s*[\\d.,]+)?)";
  const ash = one(new RegExp(`ash\\s*${N}\\s*%`, "i")), burn = one(new RegExp(`burn\\s*${N}\\s*h`, "i")) ?? one(new RegExp(`${N}\\s*h\\s*burn`, "i")), length = one(/up to\s*(\d+)\s*cm/i);
  return { ash, burn, energy: one(new RegExp(`${N}\\s*kcal`, "i")), size: length ? undefined : one(new RegExp(`${N}\\s*cm`, "i")), length, ashMax: last(ash), burnMax: last(burn), lengthMax: length };
}
/** Value and label pairs for the facts row, most asked first. */
export function factPairs(p: Product, lang: LangId): { id: string; pair: [string, string] }[] {
  const f = facts(p), w = WORDS[lang], out: { id: string; pair: [string, string] }[] = [];
  if (f.ash) out.push({ id: "ash", pair: [`${f.ash}%`, w.ash] });
  if (f.burn) out.push({ id: "burn", pair: [`${f.burn} ${w.hours}`, w.burn] });
  if (f.energy) out.push({ id: "energy", pair: [f.energy, w.energy] });
  if (f.size) out.push({ id: "size", pair: [`${f.size} cm`, w.size] });
  if (f.length) out.push({ id: "long", pair: [`${lang === "en" ? "up to " : "≤ "}${f.length} cm`, w.length] });
  // in Arabic text a range such as 1.8–3 would be shown the wrong way round without an invisible left-to-right mark before it
  return lang === "ar" ? out.map((x) => ({ ...x, pair: [`\u200e${x.pair[0]}`, x.pair[1]] })) : out;
}

// ---------------------------------------------------------------- which opening line, and what the shots say after it
const day = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86400000);
const fromKey = (c: Category): From => (c === "sawdust" ? "sawdust" : c === "hardwood" ? "hardwood" : "coconut");
/** Opening lines that fit the angle and that the product has a number for. */
export function hooksFor(angle: AngleId, p: Product): HookId[] {
  const f = facts(p), ok = (h: HookId) => (h === "ash" || h === "ashMax" ? !!f.ash && (h === "ash" || p.category === "coconut") : h === "burn" || h === "burnMax" ? !!f.burn : h === "long" ? !!f.length : true);
  const want: Record<AngleId, HookId[]> = { "close-up": ["ashMax", "burnMax", "long"], burn: ["burn", "ash", "burnMax"], process: ["from"], packing: ["one", "inside"], quality: ["tested", "report"], question: ["moq", "port", "ash", "burn"] };
  const list = want[angle].filter(ok); return list.length ? list : ["from"];
}
/** The day's opening line. It changes from day to day, and when the owner asks for other words (skip). */
export function hookFor(angle: AngleId, p: Product, date: string, skip = 0): HookId { const l = hooksFor(angle, p); return l[(((day(date) || 0) + skip) % l.length + l.length) % l.length]; }

export function hookText(h: HookId, p: Product, lang: LangId): string {
  const w = WORDS[lang].hook, f = facts(p); if (h === "from") return w.from[fromKey(p.category)];
  return w[h].replace(/\{n\} (cm|سم)/, "{n}\u00a0$1").replace("{n}", (h === "ashMax" ? f.ashMax : h === "burnMax" ? f.burnMax : f.lengthMax) ?? "");
}
export const typeName = (p: Product, lang: LangId) => `${PACKS[lang].type[p.category]}${p.variety ? ` (${p.variety})` : ""}`;

export interface Texts { hook: string; hookId: HookId; kicker: string; statements: [string, string][]; about: string[]; facts: [string, string][]; ask: string; reply: string; site: string }
/** Everything a day says on screen, in one language. The first statement answers the opening line. */
export function dayTexts(angle: AngleId, p: Product, lang: LangId, date: string, skip = 0): Texts {
  const h = hookFor(angle, p, date, skip), w = WORDS[lang], pairs = factPairs(p, lang), get = (id: string) => pairs.find((x) => x.id === id)?.pair;
  const extra: Record<string, [string, string]> = { lab: w.lab, moq: w.moq, port: w.port }, by = (id: string) => get(id) ?? extra[id];
  const answer: Partial<Record<HookId, string>> = { ash: "ash", burn: "burn", moq: "moq", port: "port", inside: "moq" }, said: Partial<Record<HookId, string>> = { ashMax: "ash", burnMax: "burn", long: "long", one: "moq", tested: "lab" };
  const spec = pairs.map((x) => x.id), rest: Record<AngleId, string[]> = { "close-up": [...spec, "lab", "moq"], burn: [...spec, "lab", "moq"], process: [...spec.slice(0, 2), "lab", "moq", "port"], packing: ["moq", "port", ...spec.slice(0, 1), "lab"], quality: [...spec, "lab", "moq"], question: ["moq", "port", ...spec.slice(0, 2), "lab"] };
  const order = [...new Set([answer[h], ...rest[angle]].filter((x): x is string => !!x && x !== said[h]))], about = order.filter((x) => !!by(x)), statements = about.map((x) => by(x)!);
  return { hook: hookText(h, p, lang), hookId: h, kicker: typeName(p, lang), statements, about, facts: statements.slice(0, 3), ask: w.ask, reply: w.reply, site: SITE };
}

/** What the picture must show for these words: a question about burning next to a container looks careless. */
const SHOWS: Record<string, ShotType[]> = { ash: ["ember", "burn-test", "product"], burn: ["ember", "burn-test", "product"], energy: ["ember", "burn-test", "product"], size: ["product"], long: ["product"], moq: ["loading", "packing"], port: ["loading", "packing"], lab: ["lab", "product"], from: ["process", "product"], one: ["loading", "packing"], inside: ["loading", "packing"], tested: ["lab", "product"], report: ["lab", "product"] };
export const showsFor = (id: string): ShotType[] => SHOWS[id.replace("Max", "")] ?? ["product"];

// ---------------------------------------------------------------- captions
const TAGS: Record<From, (l: LangId) => string[]> = { coconut: (l) => PACKS[l].tags.filter((t) => !/bbq|grillen|mangal|바베큐|شواء/i.test(t)), sawdust: (l) => PACKS[l].tags.filter((t) => !/shisha|hookah|شيشة|nargile|시샤|후카|シーシャ|水タバコ/i.test(t)), hardwood: (l) => TAGS.sawdust(l) };
interface CaptionOf { angle: AngleId; date: string; skip?: number }
const tagsFor = (p: Product, lang: LangId) => TAGS[p.category === "bbq-coconut" ? "sawdust" : fromKey(p.category)](lang).map((x) => "#" + x.replace(/\s/g, ""));
const ARABIC = /[\u0600-\u06ff]/;
/** The caption a post goes out with: the English text, the Arabic text under it, then hashtags in both languages. Short places (YouTube titles, X) get
 *  the opening line in both languages, or English alone when both do not fit. */
export function bilingual(p: Product, plat: Platform, o: CaptionOf): string {
  if (plat.maxCaption === 0) return ""; const en = captionFor(p, "en", { ...plat, maxHashtags: 0 }, o), ar = captionFor(p, "ar", { ...plat, maxHashtags: 0 }, o), n = plat.maxHashtags, arTags = tagsFor(p, "ar").filter((t) => ARABIC.test(t)).slice(0, Math.max(1, Math.floor(n / 2))), tags = n > 1 ? [...tagsFor(p, "en").slice(0, n - arTags.length), ...arTags].join(" ") : "";
  const h = (l: LangId) => hookText(hookFor(o.angle, p, o.date, o.skip ?? 0), p, l), fits = (...l: string[]) => l.find((t) => t.length <= plat.maxCaption);
  if (plat.id.startsWith("yt-")) return fits(`${en} | ${h("ar")}`) ?? en;
  if (plat.maxCaption < 400) { const t = `${h("en")}\n${h("ar")}\n${SITE}`; return fits(`${t} ${tags}`, t) ?? en; }
  return fits(`${en}\n\n${ar}${tags ? `\n\n${tags}` : ""}`, `${en}\n\n${ar}`) ?? en;
}
/** Caption for one platform and language: the same opening line as the picture, the numbers, the terms, and what to send for a quotation. */
export function captionFor(p: Product, lang: LangId, plat: Platform, o: CaptionOf): string {
  if (plat.maxCaption === 0) return "";
  const w = WORDS[lang], h = hookFor(o.angle, p, o.date, o.skip ?? 0), hook = hookText(h, p, lang), type = typeName(p, lang), end = (t: string) => (/[?؟？.。]$/.test(t) ? t : `${t}.`);
  const spec = `${type}: ${factPairs(p, lang).map((x) => (/kcal|كالوري/.test(x.pair[1]) ? x.pair.join(" ") : `${x.pair[1]} ${x.pair[0]}`)).join(lang === "ar" ? "، " : lang === "ja" ? "、" : ", ")}${lang === "ja" ? "。" : "."}`;
  if (plat.id.startsWith("yt-")) { const t = `${hook} ${hook.endsWith("?") || hook.endsWith("؟") ? "" : "| "}${type}`.replace(/\s+/g, " "); return t.length > plat.maxCaption ? hook : t; }
  const tags = tagsFor(p, lang).slice(0, plat.maxHashtags).join(" ");
  if (plat.maxCaption < 400) { const t = `${end(hook)} ${spec} ${SITE}`; const full = `${t} ${tags}`; return full.length <= plat.maxCaption ? full : t.length <= plat.maxCaption ? t : `${end(hook)} ${SITE}`; }
  const first = ["moq", "port", "one", "inside", "from"].includes(h) ? [w.c.terms, spec, w.c.lab] : ["tested", "report"].includes(h) ? [w.c.lab, spec, w.c.terms] : [spec, w.c.lab, w.c.terms];
  const text = [end(hook), "", first.join("\n"), "", `${w.c.send} ${SITE}`].join("\n"), out = tags ? `${text}\n\n${tags}` : text;
  return out.length <= plat.maxCaption ? out : text.length <= plat.maxCaption ? text : `${end(hook)}\n${first[0]}\n${w.ask}: ${SITE}`;
}

/** Words and habits that make a post look machine-made or pushy. Used by the review; the templates above contain none of them. */
export const SLOP = /[!！—]|\p{Extended_Pictographic}|\b(premium quality|high[- ]quality|top[- ]notch|world[- ]class|game[- ]?changer|unlock|unleash|elevate|discover|experience the|next level|ultimate|perfect for|look no further|introducing|crafted|passion|solution[s]?|seamless|revolution\w*|sourcing charcoal|why choose|one[- ]stop|kualitas terbaik|solusi)\b/iu;
export const slopIn = (t: string) => t.match(SLOP)?.[0] ?? null;

/** A caption for a product without a content day (checks, benchmarks, quick pictures). */
export const caption = (p: Product, lang: LangId, plat: Platform) => captionFor(p, lang, plat, { angle: "close-up", date: "2026-01-01" });
