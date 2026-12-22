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
