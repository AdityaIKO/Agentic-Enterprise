import type { Category, Incoterm, ParsedRfq } from "../types";

const PORTS: Record<string, { port: string; country: string }> = {
  jeddah: { port: "Jeddah", country: "Saudi Arabia" }, dammam: { port: "Dammam", country: "Saudi Arabia" }, riyadh: { port: "Riyadh (via Dammam)", country: "Saudi Arabia" },
  hamburg: { port: "Hamburg", country: "Germany" }, rotterdam: { port: "Rotterdam", country: "Netherlands" }, antwerp: { port: "Antwerp", country: "Belgium" },
  busan: { port: "Busan", country: "South Korea" }, incheon: { port: "Incheon", country: "South Korea" },
  mersin: { port: "Mersin", country: "Turkey" }, istanbul: { port: "Istanbul", country: "Turkey" }, izmir: { port: "Izmir", country: "Turkey" },
  "jebel ali": { port: "Jebel Ali", country: "United Arab Emirates" }, dubai: { port: "Jebel Ali", country: "United Arab Emirates" },
  yokohama: { port: "Yokohama", country: "Japan" }, tokyo: { port: "Tokyo", country: "Japan" },
  "umm qasr": { port: "Umm Qasr", country: "Iraq" }, basra: { port: "Umm Qasr", country: "Iraq" }, latakia: { port: "Latakia", country: "Syria" }, aqaba: { port: "Aqaba", country: "Jordan" },
  beirut: { port: "Beirut", country: "Lebanon" }, bierut: { port: "Beirut", country: "Lebanon" }, aden: { port: "Aden", country: "Yemen" }, thessaloniki: { port: "Thessaloniki", country: "Greece" },
  "ambarlı": { port: "Ambarli", country: "Turkey" }, ambarli: { port: "Ambarli", country: "Turkey" }, sokhna: { port: "Sokhna", country: "Egypt" }, shuwaikh: { port: "Shuwaikh", country: "Kuwait" }, sohar: { port: "Sohar", country: "Oman" },
  "بيروت": { port: "Beirut", country: "Lebanon" }, "عدن": { port: "Aden", country: "Yemen" }, "العقبة": { port: "Aqaba", country: "Jordan" }, "ام قصر": { port: "Umm Qasr", country: "Iraq" }, "أم قصر": { port: "Umm Qasr", country: "Iraq" }, "اللاذقية": { port: "Latakia", country: "Syria" },
  "marseille": { port: "Marseille", country: "France" }, "fos-sur-mer": { port: "Fos", country: "France" }, "le havre": { port: "Le Havre", country: "France" },
  "barcelona": { port: "Barcelona", country: "Spain" }, "valencia": { port: "Valencia", country: "Spain" }, "algeciras": { port: "Algeciras", country: "Spain" },
  "gdansk": { port: "Gdansk", country: "Poland" }, "gdańsk": { port: "Gdansk", country: "Poland" }, "gdynia": { port: "Gdynia", country: "Poland" },
  "houston": { port: "Houston", country: "United States" }, "new york": { port: "New York", country: "United States" }, "los angeles": { port: "Los Angeles", country: "United States" }, "long beach": { port: "Long Beach", country: "United States" }, "savannah": { port: "Savannah", country: "United States" }, "miami": { port: "Miami", country: "United States" },
  "santos": { port: "Santos", country: "Brazil" }, "paranagua": { port: "Paranagua", country: "Brazil" }, "paranaguá": { port: "Paranagua", country: "Brazil" }, "itajai": { port: "Itajai", country: "Brazil" }, "itajaí": { port: "Itajai", country: "Brazil" },
  "alexandria": { port: "Alexandria", country: "Egypt" }, "port said": { port: "Port Said", country: "Egypt" }, "damietta": { port: "Damietta", country: "Egypt" },
  "melbourne": { port: "Melbourne", country: "Australia" }, "sydney": { port: "Sydney", country: "Australia" }, "brisbane": { port: "Brisbane", country: "Australia" }, "fremantle": { port: "Fremantle", country: "Australia" },
  "felixstowe": { port: "Felixstowe", country: "United Kingdom" }, "southampton": { port: "Southampton", country: "United Kingdom" }, "london": { port: "London Gateway", country: "United Kingdom" }, "liverpool": { port: "Liverpool", country: "United Kingdom" },
  "doha": { port: "Hamad Port", country: "Qatar" }, "hamad port": { port: "Hamad Port", country: "Qatar" },
  "osaka": { port: "Osaka", country: "Japan" }, "kobe": { port: "Kobe", country: "Japan" }, "nagoya": { port: "Nagoya", country: "Japan" },
  "bremerhaven": { port: "Bremerhaven", country: "Germany" },
  "genoa": { port: "Genoa", country: "Italy" }, "genova": { port: "Genoa", country: "Italy" }, "naples": { port: "Naples", country: "Italy" }, "napoli": { port: "Naples", country: "Italy" },
  "piraeus": { port: "Piraeus", country: "Greece" },
  "casablanca": { port: "Casablanca", country: "Morocco" },
  "khor fakkan": { port: "Khor Fakkan", country: "United Arab Emirates" }, "sharjah": { port: "Sharjah", country: "United Arab Emirates" }, "abu dhabi": { port: "Khalifa Port", country: "United Arab Emirates" },
  "gemlik": { port: "Gemlik", country: "Turkey" }, "iskenderun": { port: "Iskenderun", country: "Turkey" },
  "jiddah": { port: "Jeddah", country: "Saudi Arabia" },
  "الدوحة": { port: "Hamad Port", country: "Qatar" }, "جدة": { port: "Jeddah", country: "Saudi Arabia" }, "الدمام": { port: "Dammam", country: "Saudi Arabia" }, "دبي": { port: "Jebel Ali", country: "United Arab Emirates" }, "الاسكندرية": { port: "Alexandria", country: "Egypt" },
};
/** Country names as buyers write them, also in their own language. */
const COUNTRIES: Record<string, string> = {
  "saudi arabia": "Saudi Arabia", ksa: "Saudi Arabia", "suudi arabistan": "Saudi Arabia", germany: "Germany", deutschland: "Germany", almanya: "Germany", netherlands: "Netherlands", holland: "Netherlands", nederland: "Netherlands", belgium: "Belgium", belgique: "Belgium", "belgië": "Belgium", "south korea": "South Korea", korea: "South Korea",
  turkey: "Turkey", "türkiye": "Turkey", turkiye: "Turkey", "united arab emirates": "United Arab Emirates", uae: "United Arab Emirates", emirates: "United Arab Emirates", japan: "Japan", iraq: "Iraq", irak: "Iraq", syria: "Syria", suriye: "Syria", jordan: "Jordan", lebanon: "Lebanon", liban: "Lebanon", yemen: "Yemen", kuwait: "Kuwait", qatar: "Qatar", bahrain: "Bahrain", oman: "Oman",
  egypt: "Egypt", greece: "Greece", macedonia: "Macedonia", uzbekistan: "Uzbekistan", "özbekistan": "Uzbekistan", ozbekistan: "Uzbekistan", france: "France", "united kingdom": "United Kingdom", uk: "United Kingdom", england: "United Kingdom", scotland: "United Kingdom", spain: "Spain", "españa": "Spain", poland: "Poland", polska: "Poland", "united states": "United States", usa: "United States",
  brazil: "Brazil", brasil: "Brazil", australia: "Australia", italy: "Italy", italia: "Italy", morocco: "Morocco", maroc: "Morocco", algeria: "Algeria", "algérie": "Algeria", tunisia: "Tunisia", tunisie: "Tunisia", libya: "Libya", palestine: "Palestine", russia: "Russia", canada: "Canada", portugal: "Portugal", romania: "Romania", ukraine: "Ukraine", azerbaijan: "Azerbaijan", malaysia: "Malaysia", india: "India", pakistan: "Pakistan",
};
/** A place name at the start of a word ("Mersin'e", "Mersinde"), never inside another one ("laden" is not Aden, "woman" is not Oman). Arabic joins words ("to Beirut" is one word), so there any position counts. */
const names = (low: string, k: string) => (/[؀-ۿ]/.test(k) ? low.includes(k) : new RegExp(`(?:^|[^\\p{L}])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${k.length <= 4 ? "(?=$|[^\\p{L}])" : ""}`, "u").test(low));
const AR_COUNTRY: Record<string, string> = { "العراق": "Iraq", "سوريا": "Syria", "الأردن": "Jordan", "الاردن": "Jordan", "لبنان": "Lebanon", "اليمن": "Yemen", "الكويت": "Kuwait", "مصر": "Egypt", "السعودية": "Saudi Arabia", "الإمارات": "United Arab Emirates", "تركيا": "Turkey", "قطر": "Qatar", "البحرين": "Bahrain", "عمان": "Oman", "المغرب": "Morocco", "الجزائر": "Algeria", "تونس": "Tunisia", "ليبيا": "Libya", "فلسطين": "Palestine", "ألمانيا": "Germany", "فرنسا": "France" };
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

export const MOQ = { "20ft": { min: 12, max: 17 }, "40ft": { min: 25, max: 27 } } as const;   // krakacoal.com

// Grade keywords (your price sheet). Hardwood and sawdust names come first: "premium tamarind" is hardwood, not coconut Premium.
const GRADES: [RegExp, string, Category][] = [
  [/halaban/i, "hard-halaban", "hardwood"], [/tamarind|\basam\b|demirhindi/i, "hard-tamarind", "hardwood"], [/(std\.?|standard)\s*mix(ed)?|mixed hardwood|karışık sert/i, "hard-mixed", "hardwood"],
  [/[Gg]rade\s*[Aa][Bb]\b|\b[Aa][Bb]\s*[Gg]rade|\bAB\b/, "saw-ab", "sawdust"], [/[Gg]rade\s*[Bb][Cc]\b|\b[Bb][Cc]\s*[Gg]rade|\bBC\b/, "saw-bc", "sawdust"], [/[Gg]rade\s*[Cc][Dd]\b|\b[Cc][Dd]\s*[Gg]rade|\bCD\b/, "saw-cd", "sawdust"],   // capitals, or with the word grade: a small "ab" is German for "from"
  [/platinum|بلاتين/i, "coco-platinum", "coconut"], [/premium|premiyum|بريميوم/i, "coco-premium", "coconut"], [/\bmedium\b|ميديوم|ميديام/i, "coco-medium", "coconut"],
];
// Product words in the languages buyers write in. Matching is by substring on lower-case text, so Arabic and Turkish suffixes still match.
export const WORDS: Record<"shisha" | "coconut" | "bbq" | "hardwood" | "sawdust", RegExp> = {
  shisha: /shisha|hookah|narghile|nargile|nargila|شيش|نرجيل|أرجيل|ارجيل|кальян/i,
  coconut: /coconut|kelapa|batok|hindistan ?cevizi|جوز الهند|кокос|kokos|cocco|coco\b|noix de coco|c[aá]scara de coco|نارگیل|ناریل|नारियल|椰|ココナ|ヤシ|코코넛|야자/i,
  bbq: /\bbbq\b|barbe(c|q)ue|barbacoa|churrasco|바베큐|バーベキュー|烧烤|barbekü|mangal|grill|شواء|شوي|منقل|şömine|fireplace/i,
  hardwood: /hardwood|\blump\b|kayu keras|sert ağaç|sert agac|sert odun|parça kömür|خشب صلب|الخشب الصلب|mangrove|acacia/i,
  sawdust: /sawdust|briquet|briket|biriket|piriket|talaş|talas\b|serbuk|نشارة/i,
};
const toAscii = (t: string) => t.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/[０-９]/g, (d) => String(d.charCodeAt(0) - 0xff10));

export function parseRfq(text: string): ParsedRfq {
  const t = toAscii(text).replace(/\s+/g, " ");
  const low = t.toLowerCase().replace(/\u0307/g, "");   // "İ" becomes a plain i
  const p: ParsedRfq = { category: null, productId: null, gradeText: null, qtyT: null, container: null, incoterm: null, destination: null, country: null, targetPriceUsdT: null, packaging: null, deadline: null, buyerName: null, missing: [], warnings: [] };

  // product: words first (which product), then the grade within it
  // a product named only to rule it out ("we do not work with coconut shells", "no hardwood") does not count
  const NEG = /\b(?:not|no|don't|dont|never|without|except|istemiyoruz|değil|bukan|tidak)\b(?:\s+\S+){0,3}\s*$/i;
  const w = (k: keyof typeof WORDS) => { const re = new RegExp(WORDS[k].source, "giu"); for (const m of t.matchAll(re)) if (!NEG.test(t.slice(Math.max(0, m.index! - 40), m.index))) return true; return false; };
  const found: Category[] = [];
  if (w("shisha")) found.push("coconut");
  if (w("coconut") && w("bbq") && !w("shisha")) found.push("bbq-coconut");
  else if (w("coconut") && !w("shisha")) found.push("coconut");                       // coconut charcoal with no BBQ word: shisha, the common case
  if (w("hardwood")) found.push("hardwood");
  if (w("sawdust")) found.push("sawdust");
  for (const [re, id, cat] of GRADES) { const m = t.match(re); if (m && (!found.length || found.includes(cat) || (cat === "coconut" && found.includes("bbq-coconut")))) {
    const c = cat === "coconut" && found.includes("bbq-coconut") ? "bbq-coconut" : cat;
    p.productId = c === "bbq-coconut" ? "bbq-coco-premium" : id; if (!found.includes(c)) found.push(c); p.gradeText = m[0]; break; } }
  if (!found.length && /\b(restaurant|kayu)\b/i.test(t)) found.push("hardwood");
  if (/all (?:your )?products|all (?:types|kinds) of (?:your )?charcoal|tüm (?:ürünler|çeşitler|kömür)|her ?çeşit|جميع (?:الأنواع|المنتجات)|كل (?:الأنواع|المنتجات)|semua produk/iu.test(t))
    for (const c of ["coconut", "bbq-coconut", "hardwood", "sawdust"] as Category[]) if (!found.includes(c)) found.push(c);   // "a quote for all your products"
  p.category = found[0] ?? null;
  if (found.length > 1) p.otherCategories = [...new Set(found.slice(1))].filter((c) => c !== p.category);
  if (!p.category && w("bbq")) { p.bbqUnspecified = true; p.warnings.push("BBQ charcoal without the product: ask whether coconut shell, hardwood lump or sawdust briquette."); }
  if (p.productId && !s_has(p.productId, p.category)) p.productId = null;
  const named = GRADES.filter(([re, , cat]) => cat === p.category && re.test(t)).map(([, id]) => id);
  if (p.productId && named.length > 1) { p.productId = null; p.warnings.push(`Names more than one grade (${named.join(", ")}): ask which one he wants, or quote them side by side.`); }   // "how do AB and CD differ?" is a question, not a choice
  if (p.category && !p.productId) p.warnings.push(`Grade not stated for ${CATEGORY_LABEL[p.category].toLowerCase()}: ask which grade (see Products), or offer the most-ordered one.`);
  if (p.otherCategories?.length) p.warnings.push(`Also asked about: ${p.otherCategories.map((c) => CATEGORY_LABEL[c].toLowerCase()).join(", ")}. One product per container.`);

  const qty = t.match(/(\d{1,3}(?:[.,]\d+)?)\s*(mt|metric tons?|tonnes?|tons?|tonn?en|tonelad\p{L}*|tonnellat\p{L}*|ton\p{L}{0,3}|тонн\p{L}*|т|تن|टन|ตัน|tấn|톤|トン|吨|噸|t|طن)(?=$|[^\p{L}])/iu);
  const kgs = [...t.matchAll(/(\d{1,3}(?:[.,]\d{3})+|\d{3,6})\s*(?:kgs?|kğ|كغ|كيلو)(?=$|[^\p{L}])/giu)].map((m) => parseInt(m[1].replace(/[.,]/g, ""), 10)).filter((n) => n >= 1000);
  const cont = t.match(/(20|40)\s*(?:'|’|-?\s*(?:ft|foot|feet|fit|fitlik|hc|hq|gp|lık|lik|luk|lük)|\s*قدم)/i) ?? (/عشرين\s*قدم/.test(t) ? ["", "20"] : /(أربعين|اربعين)\s*قدم/.test(t) ? ["", "40"] : null);
  if (cont) p.container = cont[1] === "20" ? "20ft" : "40ft";
  if (qty) p.qtyT = parseFloat(qty[1].replace(",", "."));
  else if (kgs.length) p.qtyT = Math.max(...kgs) / 1000;                                   // "13,000 kg of 27 mm and 13,000 kg of 28 mm, total 26,000 kg": the total
  const nCont = t.match(/(\d+)\s*(?:x|adet|×)?\s*(?:20|40)?\s*(?:'|ft|lık|lik|-foot)?\s*(?:fcl|containers?|konteyn\p{L}*|conteyn\p{L}*|حاويات|حاوية)/iu);
  if (p.qtyT === null && nCont && p.container && parseInt(nCont[1], 10) <= 20) p.qtyT = parseInt(nCont[1], 10) * MOQ[p.container].max;
  if (p.qtyT === null && p.container) { p.qtyT = MOQ[p.container].max; p.warnings.push(`Quantity not stated; assuming one full ${p.container} (${p.qtyT} t).`); }
  if (p.qtyT !== null && !p.container) p.container = p.qtyT <= MOQ["20ft"].max ? "20ft" : "40ft";

  const inc = t.match(/\b(FOB|CFR|CIF)\b/i);
  if (inc) p.incoterm = inc[1].toUpperCase() as Incoterm;

  for (const k of Object.keys(PORTS)) if (names(low, k)) { p.destination = PORTS[k].port; p.country = PORTS[k].country; break; }
  if (!p.country) for (const [k, c] of Object.entries(COUNTRIES)) if (names(low, k)) { p.country = c; break; }
  if (!p.country) for (const [ar, c] of Object.entries(AR_COUNTRY)) if (t.includes(ar)) { p.country = c; break; }

  const price = t.match(/\$?\s*(\d{3,4})(?:\.\d+)?\s*(?:usd|\$)?\s*(?:\/|per)\s*(?:mt|ton|tonne|t)\b/i) || t.match(/target(?: price)?[^\d]{0,15}\$?\s*(\d{3,4})/i);
  if (price) p.targetPriceUsdT = parseInt(price[1], 10);

  const packs = [...t.matchAll(/(\d{1,2})\s*kg\s*(bags?|sacks?|cartons?|boxes|box)/gi)];
  if (packs.length) { const pk = packs[packs.length - 1]; p.packaging = `${pk[1]} kg ${pk[2].toLowerCase()}`; }   // last mention wins ("25 kg... actually 10 kg")

  const within = t.match(/within\s+(\d+)\s*(days?|weeks?)/i);
  const mon = MONTHS.find((m) => low.includes(m));
  if (within) {
    const days = parseInt(within[1], 10) * (within[2].startsWith("w") ? 7 : 1);
    p.deadline = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  } else if (/next month/.test(low) || /(this month|end of (the )?month)/.test(low)) {
    const now = new Date();
    const add = /next month/.test(low) ? 1 : 0;
    p.deadline = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + add + 1, 0)).toISOString().slice(0, 10);
  } else if (mon) {
    const y = t.match(/\b(20\d\d)\b/);
    const now = new Date();
    let year = y ? parseInt(y[1], 10) : now.getFullYear();
    const mi = MONTHS.indexOf(mon);
    if (!y && mi < now.getMonth()) year += 1;
    p.deadline = new Date(Date.UTC(year, mi + 1, 0)).toISOString().slice(0, 10);   // end of that month
  }

  const sign = t.match(/(?:[Rr]egards|[Bb]est regards|[Ss]incerely|[Tt]hanks|[Tt]hank you|[Ff]rom)[,:.]?\s+([A-Z][\w.&-]+(?:\s[A-Z][\w.&-]+){0,3})/);   // signature line; capitalised closings count too
  if (sign) p.buyerName = sign[1].trim();

  for (const [k, v] of [["product", p.category], ["grade", p.productId], ["quantity", p.qtyT], ["destination", p.country], ["incoterm", p.incoterm], ["shipment deadline", p.deadline]] as const) if (v === null) p.missing.push(k);

  if (p.qtyT !== null && p.container) {
    const m = MOQ[p.container];
    if (p.qtyT < m.min) p.warnings.push(`Below MOQ: ${p.container} needs at least ${m.min} t (stated ${p.qtyT} t).`);
    if (p.qtyT > m.max) p.warnings.push(`${p.qtyT} t exceeds one ${p.container} (max ${m.max} t): needs ${Math.ceil(p.qtyT / m.max)} containers or a 40ft.`);
  }
  return p;
}

const s_has = (id: string, cat: Category | null) => !cat || id.startsWith({ coconut: "coco-", "bbq-coconut": "bbq-", sawdust: "saw-", hardwood: "hard-" }[cat]);
export const CATEGORY_LABEL: Record<Category, string> = { coconut: "Coconut shisha charcoal", "bbq-coconut": "Coconut shell BBQ charcoal", sawdust: "Sawdust charcoal", hardwood: "Hardwood charcoal" };
