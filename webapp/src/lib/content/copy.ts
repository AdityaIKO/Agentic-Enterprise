/** The words of the content studio, pure: opening lines, facts and captions in eight languages.
 *  Rules: a real question a buyer asks or a number from the spec sheet, never a slogan. No exclamation marks, no emoji, no superlatives, no prices.
 *  Every number comes from the stored product spec; every other statement is one of the verified claims (tested batches, FOB, full containers). */
import type { Category, Product } from "../types";
import { PACKS_FOR_REVIEW as PACKS, POSTED, SITE, type LangId, type Platform } from "../agents/content";
import { hashtags, PHRASES, STORY, storyId } from "./phrases";
import type { AngleId } from "./types";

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
    ash: "kül", burn: "yanma süresi", energy: "kcal/kg", size: "parça boyu", length: "uzunluk", hours: "saat", moq: ["1 konteyner", "minimum sipariş"], port: ["Orta Cava", "FOB, Endonezya"], lab: ["Laboratuvar testi", "her parti"], ask: "Teklif isteyin", reply: "Fiyat için varış limanınızı yazın",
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
/** Numbers as a reader of the language writes them: 1,8 and 6.800 in Turkish, German, Dutch and Indonesian. */
export const localNumber = (t: string, lang: LangId) => (["tr", "de", "nl", "id"].includes(lang) ? t.replace(/(\d)([.,])(?=\d)/g, (_, d: string, c: string) => d + (c === "." ? "," : ".")) : t);
/** Value and label pairs for the facts row, most asked first. */
export function factPairs(p: Product, lang: LangId): { id: string; pair: [string, string] }[] {
  const f = facts(p), w = WORDS[lang], out: { id: string; pair: [string, string] }[] = [], n = (t: string) => localNumber(t, lang), cm = lang === "ar" ? "\u0633\u0645" : "cm";
  if (f.ash) out.push({ id: "ash", pair: [lang === "tr" ? `%${n(f.ash)}` : `${n(f.ash)}${lang === "de" ? "\u00a0" : ""}%`, w.ash] });
  if (f.burn) out.push({ id: "burn", pair: [`${n(f.burn)} ${w.hours}`, w.burn] });
  if (f.energy) out.push({ id: "energy", pair: [n(f.energy), w.energy] });
  if (f.size) out.push({ id: "size", pair: [`${n(f.size)} ${cm}`, w.size] });
  if (f.length) out.push({ id: "long", pair: [`${lang === "en" ? "up to " : "\u2264 "}${f.length} ${cm}`, w.length] });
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

/** How many steps from the line of the day to this opening line. */
export function skipFor(angle: AngleId, p: Product, date: string, h: HookId): number { const n = hooksFor(angle, p).length; for (let k = 0; k < n; k++) if (hookFor(angle, p, date, k) === h) return k; return 0; }

export function hookText(h: HookId, p: Product, lang: LangId): string {
  const w = WORDS[lang].hook, f = facts(p); if (h === "from") return w.from[fromKey(p.category)];
  return w[h].replace(/\{n\} (cm|سم)/, "{n}\u00a0$1").replace("{n}", (h === "ashMax" ? f.ashMax : h === "burnMax" ? f.burnMax : f.lengthMax) ?? "");
}
export const typeName = (p: Product, lang: LangId) => (p.variety ? `${PACKS[lang].type[p.category].replace(/ \(.*\)$/, "")} (${lang === "ar" ? VARIETY_AR[p.variety] ?? p.variety : p.variety})` : PACKS[lang].type[p.category]);
const VARIETY_AR: Record<string, string> = { Halaban: "هالابان", Tamarind: "التمر الهندي" };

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

// ---------------------------------------------------------------- captions
/** Coconut charcoal without the word shisha, for places that do not allow it (TikTok). Nothing for the others: they use the full name. */
export const plainName = (p: Product, lang: LangId, plat: string): string | undefined => (plat === "tiktok" && p.category === "coconut" ? PHRASES[lang].name : undefined);
export interface CaptionOf { angle: AngleId; date: string; skip?: number; langs?: LangId[]; lines?: Partial<Record<LangId, string>> /* the copywriter's own sentences for this opening line */ }
const upper = (t: string, l: LangId) => t.replace(/^(\u200e?)(\p{L})/u, (_, m: string, c: string) => m + c.toLocaleUpperCase(l === "tr" ? "tr" : "en"));
const end = (t: string) => (/[?\u061f\uff1f.\u3002]$/.test(t) ? t : `${t}.`);
/** What a post tells after its opening line: the copywriter's sentences, else the fixed ones. */
export const storyOf = (p: Product, lang: LangId, o: CaptionOf) => o.lines?.[lang] || STORY[lang]?.[storyId(hookFor(o.angle, p, o.date, o.skip ?? 0), fromKey(p.category))] || "";
interface Keep { story: boolean | "short" /* its first sentence */; who: boolean; terms: boolean }
const firstSentence = (t: string) => t.match(/^.{25,}?[.!?\u061f\u3002](?=\s|$)/u)?.[0] ?? t;
/** One language of a caption, without hashtags: the opening line of the picture, a few sentences, the numbers and terms, and what to send for a quotation. */
export function block(p: Product, lang: LangId, plat: Platform, o: CaptionOf, keep: Keep = { story: true, who: true, terms: true }): string {
  const f = WORDS[lang], ph = PHRASES[lang], hook = end(hookText(hookFor(o.angle, p, o.date, o.skip ?? 0), p, lang)), type = plainName(p, lang, plat.id) ?? typeName(p, lang), pairs = factPairs(p, lang), told = keep.story ? storyOf(p, lang, o) : "", story = keep.story === "short" ? firstSentence(told) : told, comma = lang === "ar" ? "، " : lang === "ja" ? "、" : ", ", stop = lang === "ja" ? "。" : ".";
  if (plat.id === "linkedin") { const spec = `${type}: ${pairs.map((x) => (x.id === "energy" ? x.pair.join(" ") : `${x.pair[1]} ${x.pair[0]}`)).join(comma)}${stop}`; return [hook, "", ...(story ? [story, ""] : []), f.c.lab, spec, ...(keep.terms ? [f.c.terms] : []), "", `${f.c.send} ${SITE}`].join("\n"); }      // sentences, as importers read them
  const tick = (label: string, value: string) => `\u2705 ${upper(label, lang)}: ${value}`, facts = pairs.map((x) => (x.id === "energy" ? `\u2705 ${x.pair.join(" ")}` : tick(ph.labels?.[x.id] ?? x.pair[1], x.id === "burn" ? x.pair[0].replace(/ \S+$/, ` ${ph.hours}`) : x.pair[0])));
  return [hook, "", ...(story ? [story, ""] : []), ...(keep.who ? [ph.who.replace("{t}", type)] : [`${type}:`]), ...facts, `\u2705 ${f.c.lab.replace(/[.\u3002]$/, "")}`, ...(keep.terms ? [`\u2705 ${ph.full}`, tick(f.moq[1], ph.one)] : []), "", `${f.c.send} ${SITE}`].join("\n");
}
const LEVELS: Keep[] = [{ story: true, who: true, terms: true }, { story: "short", who: true, terms: true }, { story: "short", who: false, terms: true }, { story: false, who: false, terms: true }, { story: false, who: false, terms: false }];
/** Hashtags per language that a place still takes: one from every language in turn, the most fitting first. */
function share(langs: LangId[], p: Product, hook: HookId, plat: Platform, room: number): Map<LangId, string[]> {
  const short = plat.kind === "video", pools = langs.map((l) => hashtags(l, p.category, hook, { tiktok: plat.id === "tiktok", reach: short }).map((t) => `#${t}`)), out = new Map<LangId, string[]>(langs.map((l) => [l, []])), used = new Set<string>(); let n = 0, left = room;
  for (let k = 0; k < 40; k++) langs.forEach((l, i) => { const t = pools[i][k]; if (!t || n >= plat.maxHashtags || used.has(t.toLowerCase()) || left < t.length + 1) return; used.add(t.toLowerCase()); out.get(l)!.push(t); n++; left -= t.length + 1; });
  return out;
}
/** The caption a post goes out with: every language under the other, each with its own hashtags. It gets shorter step by step where a place takes less text; the
 *  first language always stays. Short places (YouTube titles, X) get the opening line. */
export function fullCaption(p: Product, plat: Platform, o: CaptionOf): string {
  if (plat.maxCaption === 0) return ""; const langs = o.langs?.length ? o.langs : POSTED, h = hookFor(o.angle, p, o.date, o.skip ?? 0), line = (l: LangId) => hookText(h, p, l), fits = (...l: string[]) => l.find((t) => t.length <= plat.maxCaption), second = langs.find((l) => l !== langs[0]);
  if (plat.id.startsWith("yt-")) { const hook = line(langs[0]), one = `${hook} ${/[?\u061f]$/.test(hook) ? "" : "| "}${typeName(p, langs[0])}`.replace(/\s+/g, " "); return fits(...(second ? [`${one} | ${line(second)}`] : []), one, hook) ?? hook.slice(0, plat.maxCaption); }
  if (plat.maxCaption < 400) { const tags = [...share(langs, p, h, plat, 60).values()].flat().join(" "), t = `${end(line(langs[0]))}${second ? `\n${line(second)}` : ""}\n${SITE}`; return fits(`${t} ${tags}`, t, `${end(line(langs[0]))} ${SITE}`) ?? SITE; }
  const least = Math.min(140, plat.maxHashtags * 16), tries: [LangId[], (i: number) => Keep][] = [];
  for (let first = 0; first < LEVELS.length; first++) for (let more = first; more < LEVELS.length; more++) tries.push([langs, (i) => LEVELS[i ? more : first]]);
  tries.sort((a, b) => LEVELS.indexOf(a[1](0)) * 2 + LEVELS.indexOf(a[1](1)) - LEVELS.indexOf(b[1](0)) * 2 - LEVELS.indexOf(b[1](1))); for (let n = langs.length - 1; n > 0; n--) tries.push([langs.slice(0, n), () => LEVELS[0]], [langs.slice(0, n), () => LEVELS[4]]);
  for (const [some, keep] of tries) {
    const blocks = some.map((l, i) => block(p, l, plat, o, keep(i))), size = blocks.join("\n\n").length, room = plat.maxCaption - size - some.length * 2; if (room < least && !(some.length === 1 && room >= 0)) continue;
    const tags = share(some, p, h, plat, room); if (plat.maxHashtags <= 8) return [...blocks, some.flatMap((l) => tags.get(l)!).join(" ")].filter(Boolean).join("\n\n");
    return blocks.map((b, i) => { const t = tags.get(some[i])!; return t.length ? `${b}\n\n${t.join(" ")}` : b; }).join("\n\n");
  }
  return `${end(line(langs[0]))} ${SITE}`;
}
/** The caption in one language alone, to copy. */
export const captionFor = (p: Product, lang: LangId, plat: Platform, o: CaptionOf): string => fullCaption(p, plat, { ...o, langs: [lang] });
/** YouTube shows the title and, below the video, this text. More than 60 hashtags and YouTube ignores them all. */
export const YOUTUBE_TEXT = { maxCaption: 4800, maxHashtags: 55 };
export const videoText = (p: Product, plat: Platform, o: CaptionOf): string => fullCaption(p, { ...plat, id: "ig-reel", kind: "video", ...YOUTUBE_TEXT }, o);
/** TikTok turns only a few hashtags into links, and only when they are typed and picked from its list. */
export const TYPE_BY_HAND = 5;
export function byHandTags(p: Product, o: CaptionOf, langs: LangId[] = o.langs?.length ? o.langs : POSTED): string[] { const h = hookFor(o.angle, p, o.date, o.skip ?? 0), pools = langs.map((l) => hashtags(l, p.category, h, { tiktok: true })), out: string[] = []; for (let k = 0; out.length < TYPE_BY_HAND && k < 5; k++) for (const q of pools) if (q[k] && !out.includes(`#${q[k]}`) && out.length < TYPE_BY_HAND) out.push(`#${q[k]}`); return out; }

/** Words and habits that make a post look machine-made or pushy. Used by the review; the templates above contain none of them. */
export const SLOP = /[!！—]|\p{Extended_Pictographic}|\b(premium quality|high[- ]quality|top[- ]notch|world[- ]class|game[- ]?changer|unlock|unleash|elevate|discover|experience the|next level|ultimate|perfect for|look no further|introducing|crafted|passion|solution[s]?|seamless|revolution\w*|sourcing charcoal|why choose|one[- ]stop|kualitas terbaik|solusi)\b/iu;
export const slopIn = (t: string) => t.replace(/\u2705/g, "").match(SLOP)?.[0] ?? null;      // the tick in front of a fact is ours

/** A caption for a product without a content day (checks, benchmarks, quick pictures). */
export const caption = (p: Product, lang: LangId, plat: Platform) => captionFor(p, lang, plat, { angle: "close-up", date: "2026-01-01" });
