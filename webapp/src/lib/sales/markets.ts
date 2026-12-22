/** Markets the buyer researcher can look in, with how much each buys and how it may be contacted.
 *  demand: a starting weight per product, 0 to 10. For coconut the order follows where Indonesia's coconut briquettes went in 2026 (TradeInt figures
 *  quoted by a trade publication: Saudi Arabia 10.1, Turkey 7.4, Germany 5.6 million USD, then Lebanon and Iraq); the rest is an assumption. Results
 *  from the owner's own leads outweigh it after a few runs.
 *  mail: whether an unsolicited business e-mail is acceptable. "consent" = the law asks for consent first, so a call or a letter comes first and
 *  the draft is sent once they agree; "optout" = allowed with a clear way to say no; "check" = not confirmed. General information, not legal advice. */
import type { Category } from "../types";

export interface Market { name: string; lang: string; demand: Partial<Record<Category, number>>; mail: "optout" | "consent" | "check" }
const m = (name: string, lang: string, mail: Market["mail"], demand: Market["demand"]): Market => ({ name, lang, mail, demand });
export const MARKETS: Market[] = [
  m("Saudi Arabia", "ar", "check", { coconut: 10, "bbq-coconut": 3, hardwood: 5 }), m("Turkey", "tr", "optout", { coconut: 7.4, "bbq-coconut": 3, sawdust: 3, hardwood: 3 }), m("Germany", "de", "consent", { coconut: 5.6, "bbq-coconut": 4, hardwood: 4, sawdust: 2 }),
  m("Lebanon", "en", "check", { coconut: 4.5, hardwood: 1 }), m("Iraq", "ar", "check", { coconut: 4, "bbq-coconut": 1.5, hardwood: 2 }), m("United Arab Emirates", "en", "consent", { coconut: 4, "bbq-coconut": 2, hardwood: 4 }),
  m("Netherlands", "en", "check", { coconut: 3, "bbq-coconut": 3, hardwood: 2 }), m("South Korea", "ko", "consent", { sawdust: 6, hardwood: 5, "bbq-coconut": 2 }), m("Japan", "ja", "consent", { hardwood: 5, sawdust: 4, "bbq-coconut": 2 }),
  m("Jordan", "ar", "check", { coconut: 3, hardwood: 1 }), m("Kuwait", "ar", "check", { coconut: 2.5, hardwood: 2.5 }), m("Qatar", "en", "check", { coconut: 2, hardwood: 2 }), m("France", "fr", "check", { coconut: 2.5, "bbq-coconut": 2, hardwood: 2 }),
  m("United Kingdom", "en", "optout", { coconut: 2.5, "bbq-coconut": 3, hardwood: 3 }), m("Spain", "es", "check", { coconut: 2, "bbq-coconut": 2 }), m("Poland", "en", "consent", { coconut: 2, "bbq-coconut": 1.5 }), m("United States", "en", "optout", { coconut: 4, "bbq-coconut": 3, hardwood: 3 }),
  m("Brazil", "pt", "check", { coconut: 3 }), m("Egypt", "ar", "check", { coconut: 1.5 }), m("Australia", "en", "consent", { coconut: 2, "bbq-coconut": 3, hardwood: 3 }),
];
export const marketOf = (name?: string) => MARKETS.find((x) => x.name.toLowerCase() === (name ?? "").toLowerCase());
export const mailNote = (country?: string): string => {
  const x = marketOf(country);
  return x?.mail === "consent" ? `${x.name} asks for consent before advertising messages, and that can include LinkedIn and contact forms: a phone call or a letter comes first, this text once they agree.` : x?.mail === "optout" ? "A business e-mail with a clear way to say no is generally accepted here." : "Rules for cold e-mail here are not confirmed: a contact form or a call is the safe way.";
};
/** What to look for, per product. */
export const ANGLES: Record<Category, string[]> = {
  coconut: ["importers and wholesalers of coconut hookah (shisha) charcoal", "hookah and shisha brands that sell coconut charcoal under their own name", "distributors of hookah and tobacco accessories to lounges and shops"],
  "bbq-coconut": ["importers and wholesalers of coconut shell BBQ briquettes", "BBQ and grill brands that sell briquettes under their own name"],
  sawdust: ["importers and wholesalers of pressed sawdust charcoal for restaurants", "restaurant and grill suppliers that distribute charcoal"],
  hardwood: ["importers and wholesalers of natural lump charcoal for restaurants", "BBQ brands and foodservice suppliers that distribute lump charcoal"],
};

/** What buyers and sellers of charcoal type into a search engine there. A good first query finds the trade; an English one finds Indonesian exporters. */
const TYPED: Record<string, { language: string; shisha: string[]; grill: string[] }> = {
  ar: { language: "Arabic", shisha: ["فحم شيشة جوز الهند جملة", "شركة استيراد فحم أراكيل", "موزع فحم معسل كوكو"], grill: ["فحم شواء جملة مطاعم", "مستورد فحم للمطاعم"] }, tr: { language: "Turkish", shisha: ["hindistan cevizi nargile kömürü toptan", "nargile kömürü ithalatçı firma", "nargile malzemeleri toptancı"], grill: ["mangal kömürü toptan ithalat", "restoran kömürü tedarikçi"] },
  de: { language: "German", shisha: ["Kokos Shisha Kohle Großhandel", "Naturkohle Shisha Importeur", "Shisha Großhandel Kohle"], grill: ["Kokos Grillbriketts Großhandel", "Holzkohle Gastronomie Importeur"] }, nl: { language: "Dutch", shisha: ["kokos kooltjes waterpijp groothandel", "shisha groothandel kolen"], grill: ["kokosbriketten groothandel", "houtskool horeca importeur"] },
  fr: { language: "French", shisha: ["charbon chicha coco grossiste", "importateur charbon naturel chicha"], grill: ["charbon restaurant grossiste importateur", "briquettes coco barbecue grossiste"] }, es: { language: "Spanish", shisha: ["carbón de coco cachimba mayorista", "distribuidor carbón natural cachimba"], grill: ["carbón vegetal hostelería importador", "briquetas de coco barbacoa mayorista"] },
  pt: { language: "Portuguese", shisha: ["carvão de coco narguile atacado", "importadora carvão narguile"], grill: ["carvão churrasco atacado importador"] }, pl: { language: "Polish", shisha: ["węgiel kokosowy do shishy hurtownia", "importer węgla do fajki wodnej"], grill: ["brykiet kokosowy hurt", "węgiel drzewny gastronomia importer"] },
  ko: { language: "Korean", shisha: ["물담배 숯 도매"], grill: ["성형탄 수입 도매", "고깃집 숯 유통 수입", "참숯 비장탄 수입업체"] }, ja: { language: "Japanese", shisha: ["シーシャ 炭 卸"], grill: ["オガ炭 輸入 卸", "業務用 木炭 輸入商社"] },
};
const SPOKEN: Record<string, string> = { Lebanon: "ar", "United Arab Emirates": "ar", Qatar: "ar", Netherlands: "nl", Poland: "pl" };   // messages go out in English there, but the trade searches in its own language
/** The language to search in and phrases to start from, or null where English is the trade's language. */
export function searchHints(market: string, category: Category): { language: string; phrases: string[] } | null { const t = TYPED[SPOKEN[market] ?? marketOf(market)?.lang ?? "en"]; return t ? { language: t.language, phrases: category === "coconut" ? t.shisha : t.grill } : null; }
