/** Market watch: dated facts from outside that change what is wise to sell, quote or ship now: sea routes, cargo rules, seasons. Every note says where it
 *  comes from, when it was checked and until when it may be trusted. After that day it stops having any effect and asks for a new check, so an old
 *  warning never steers the business. The notes below are public facts, not advice from a lawyer or a carrier.
 *  A note does three things: it warns on inquiries, orders, quotes and replies for its countries, it makes the nightly search look elsewhere first when a
 *  market cannot be reached, and it stands in the daily briefing while an open inquiry or order is touched by it. */
import type { Category, Store } from "../types";

export type Effect = "hold" /* do not promise a delivery there now */ | "careful" /* possible, ask first */ | "know" /* a rule or a date to know */;
export interface Source { label: string; url: string }
export interface WatchNote { id: string; title: string; countries: string[] /* empty = everywhere */; categories?: Category[]; effect: Effect; text: string; advice: string; sources: Source[]; checked: string; until: string; moving?: boolean /* changes by the week: checked by itself when it runs out */ }
/** What the owner or the weekly check changed about a note. */
export interface NoteChange { off?: boolean; text?: string; advice?: string; effect?: Effect; sources?: Source[]; checked?: string; until?: string; by?: "owner" | "check"; found?: { at: string; verdict: "changed" | "ended"; text: string; advice: string; effect: Effect; source: string } }
export interface WatchData { notes?: Record<string, NoteChange>; lastCheck?: string; lastError?: string }

export const EU = ["Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Denmark", "Estonia", "Finland", "France", "Germany", "Greece", "Hungary", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta", "Netherlands", "Poland", "Portugal", "Romania", "Slovakia", "Slovenia", "Spain", "Sweden"];
const MAERSK = { label: "Maersk, Middle East Operational Update 57, 23 December 2026", url: "https://www.maersk.com/news/articles/2026/12/23/middle-east-operational-update-57" };
export const NOTES: WatchNote[] = [
  { id: "gulf-closed", title: "Iraq, Kuwait, Qatar, Bahrain: no dangerous goods with Maersk", countries: ["Iraq", "Kuwait", "Qatar", "Bahrain"], effect: "hold", moving: true, checked: "2026-12-27", until: "2027-01-10",
    text: "Ships hardly pass the Strait of Hormuz. Maersk takes no dangerous goods to or from these four countries, and charcoal has been dangerous goods on every ship since 1 January 2026. Other lines may decide differently.",
    advice: "Before you quote, ask your forwarder which line takes UN 1361 to this port now, and at what price. Until then offer FOB only and promise no arrival date.", sources: [MAERSK, { label: "Status of the strait", url: "https://straits.live/" }] },
  { id: "saudi", title: "Saudi Arabia: Jeddah works, under threat and with extra charges", countries: ["Saudi Arabia"], effect: "careful", moving: true, checked: "2026-12-27", until: "2027-01-10",
    text: "On 19 December 2026 the Houthis named Jeddah and all Saudi ports on the Red Sea as targets. The port keeps working and the lines still call there, with extra charges. Maersk takes dangerous goods, so charcoal too, only to Jeddah and King Abdullah Port and only for receivers in Saudi Arabia, not to Dammam or Jubail.",
    advice: "Quote FOB, or CIF only with a forwarder's price of this week that names UN 1361 and the war-risk charge. Write in the offer that new charges of the line are for the buyer. Ask whether your cargo insurance covers war risk.",
    sources: [MAERSK, { label: "Jeddah keeps working, fewer ships wait (Hellenic Shipping News)", url: "https://www.hellenicshippingnews.com/houthi-threats-cut-ships-waiting-off-jeddah-port-by-40-but-the-port-keeps-working/" }, { label: "The threat of 19 December (The Defense Post)", url: "https://thedefensepost.com/2026/12/19/houthis-declare-jeddah-saudi-red-sea-ports-targets-urge-evacuation/" }] },
  { id: "uae-oman", title: "UAE and Oman: over Khor Fakkan, Fujairah or Sohar, space is short", countries: ["United Arab Emirates", "Oman"], effect: "careful", moving: true, checked: "2026-12-27", until: "2027-01-10",
    text: "Containers for Jebel Ali mostly land outside the Strait of Hormuz, at Khor Fakkan or Fujairah, and go on by truck. Dangerous goods are taken only while there is space, and for some classes only with a permit. Sohar confirms a booking after it has seen the dangerous goods papers. Khor Fakkan is crowded, and Maersk may move cargo on to Jebel Ali by itself.",
    advice: "Get the booking and the route confirmed for UN 1361 before you promise a date, and add time for delays and the road.", sources: [MAERSK] },
  { id: "jordan", title: "Jordan: not clear who takes charcoal to Aqaba now", countries: ["Jordan"], effect: "careful", moving: true, checked: "2026-12-27", until: "2027-01-10",
    text: "Aqaba lies on the Red Sea. Maersk's pages show limits for some cargo and accept normal containers, but do not say whether dangerous goods, so charcoal, may go there. One tracker says that all bookings are stopped.", advice: "Ask the forwarder whether a line takes UN 1361 to Aqaba before you quote anything but FOB.", sources: [{ label: "Maersk on the Red Sea", url: "https://www.maersk.com/stay-ahead" }, { label: "Status of the strait and of bookings", url: "https://straits.live/" }] },
  { id: "suez", title: "Europe, Turkey, Lebanon, Egypt: sailing time depends on the route", countries: [...EU, "Turkey", "Lebanon", "Egypt", "United Kingdom"], effect: "know", moving: true, checked: "2026-12-27", until: "2027-01-24",
    text: "About 60% of the Asia to Europe capacity uses the Suez Canal again, the rest still sails around Africa and needs clearly longer. The lines have turned back before.", advice: "Ask the forwarder which way the ship goes before you tell a buyer when it arrives.",
    sources: [{ label: "All large lines set to return to Suez", url: "https://navilinkglobal.com/news/all-major-shipping-lines-set-to-resume-suez-canal-services-nearly-two-thirds-of-asia-europe-capacity-now-back-through-the-waterway" }] },
  { id: "dg", title: "All charcoal ships as dangerous goods, UN 1361, class 4.2", countries: [], effect: "know", checked: "2026-12-27", until: "2027-12-31",
    text: "Since 1 January 2026 a test can no longer free charcoal from the rule, coconut charcoal and shisha cubes included. It must rest at least 14 days after production (or be treated with steam or nitrogen), be at most 40 °C when packed, be in approved packaging and leave room under the container's roof.",
    advice: "Ask for freight prices for UN 1361, not for general cargo. Order the weathering certificate from the supplier with every batch.",
    sources: [{ label: "MSC on the new rule", url: "https://www.msc.com/en/newsroom/customer-advisories/2025/october/imdg-42-24---regulatory-changes-to-the-transportation-of-charcoal-carbon" }, { label: "Hapag-Lloyd: declaration needed for charcoal", url: "https://www.hapag-lloyd.com/en/services-information/news/2025/12/new-imdg-regulation--mandatory-dangerous-goods-declaration-for-c.html" }] },
  { id: "eudr-wood", title: "EU: wood charcoal needs proof of where the wood grew", countries: EU, categories: ["hardwood", "sawdust"], effect: "know", checked: "2026-12-27", until: "2027-06-30",
    text: "The deforestation rule applies from 30 December 2026 to large and medium importers and from 30 June 2027 to small ones. The importer files the statement, but needs from you where the wood was cut (coordinates), when, and that it was legal.", advice: "Collect origin and coordinates per batch from the supplier now. A buyer in the EU will ask before they order.",
    sources: [{ label: "European Commission, 30 December 2026", url: "https://trade.ec.europa.eu/access-to-markets/en/news/eudr-regulation-takes-effect-30-december-2026" }, { label: "Change of the list, September 2026", url: "https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=OJ%3AL_202602102" }] },
  { id: "eudr-coconut", title: "EU: coconut charcoal is most likely outside the deforestation rule", countries: EU, categories: ["coconut", "bbq-coconut"], effect: "know", checked: "2026-12-27", until: "2027-06-30",
    text: "Since September 2026 the rule covers charcoal only when it is made from one of its listed raw materials, such as wood. Coconut is not on that list, but it is not named as an exception either.", advice: "A good argument in Europe against wood charcoal. Say \"most likely not covered\" and let the importer confirm it with their customs office.",
    sources: [{ label: "Change of the list, September 2026", url: "https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=OJ%3AL_202602102" }] },
  { id: "ramadan", title: "Ramadan 2027 begins about 8 February", countries: ["Saudi Arabia", "United Arab Emirates", "Kuwait", "Qatar", "Bahrain", "Oman", "Iraq", "Jordan", "Lebanon", "Egypt", "Turkey"], categories: ["coconut"], effect: "know", checked: "2026-12-27", until: "2027-02-08",
    text: "Shisha places buy ahead of it. With production, rest, packing and the weeks at sea, a new order no longer arrives in time; only charcoal that is ready now can.", advice: "Offer what is ready now, and sell new orders for the weeks after Eid (about 10 March).", sources: [{ label: "Expected dates (Gulf News)", url: "https://gulfnews.com/uae/ramadan/when-does-ramadan-2027-begin-everything-you-need-to-know-1.500630523" }] },
  { id: "usa-duty", title: "USA: extra duty on goods from Indonesia, not settled", countries: ["United States"], effect: "know", checked: "2026-12-27", until: "2027-02-28",
    text: "Trade pages report an extra 10% duty on Indonesian goods since July 2026, after the Supreme Court stopped the earlier tariffs. We found no word on charcoal in particular.", advice: "Quote FOB and let the importer ask the customs broker for the duty on 4402.", sources: [{ label: "Tariff measures on Indonesia", url: "https://tariffos.com/en/countries/indonesia" }] },
];

export interface LiveNote extends WatchNote { off: boolean; expired: boolean; by?: NoteChange["by"]; found?: NoteChange["found"] }
type Part = Pick<Store, "today"> & { market?: WatchData };
export function watchNotes(s: Part): LiveNote[] {
  return NOTES.map((n) => { const { off, by, found, ...c } = s.market?.notes?.[n.id] ?? {}, x = { ...n, ...Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) } as WatchNote; return { ...x, off: !!off, by, found, expired: x.until < s.today }; });
}
const RANK: Record<Effect, number> = { hold: 0, careful: 1, know: 2 };
/** The notes that count for a country (and product) today, the most serious first. General rules come along only when asked for. */
export function notesFor(s: Part, country?: string | null, category?: Category | null, general = false): LiveNote[] {
  return watchNotes(s).filter((n) => !n.off && !n.expired && (n.countries.length ? !!country && n.countries.includes(country) : general) && (!n.categories || !category || n.categories.includes(category))).sort((a, b) => RANK[a.effect] - RANK[b.effect]);
}
/** The one route note that matters when somebody asks for a delivered price or an arrival date. */
export const routeNote = (s: Part, country?: string | null) => notesFor(s, country).find((n) => n.effect !== "know");
/** How much a market is worth searching in now: full, less when it is hard to reach, little when nobody ships there. */
export const reach = (s: Part, country: string) => ({ hold: 0.15, careful: 0.7, know: 1 })[routeNote(s, country)?.effect ?? "know"];

const DELIVERED = /\b(?:cif|cfr|c&f|cnf|dap|ddp|cpt)\b|deliver|arriv|transit|teslim|liefer|livrai|entrega|توصيل|يصل|تسليم|كم يوم/iu;
/** For the owner, next to a draft or a quote: one line, or nothing. text: what is being said or asked. */
export function routeWarning(s: Part, country: string | null | undefined, text: string): string | null { const n = routeNote(s, country); return n && (n.effect === "hold" || DELIVERED.test(text)) ? `${n.title}. ${n.advice}` : null; }
