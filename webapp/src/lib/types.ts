export type Incoterm = "FOB" | "CFR" | "CIF";

export type Category = "coconut" | "bbq-coconut" | "sawdust" | "hardwood";   // coconut = coconut shisha; bbq-coconut = coconut shell BBQ

/** A supplier fills whole containers on its own (you have one or two per product line). */
export interface Supplier {
  id: string;
  name: string;
  region: string;
  categories: Category[];
  role: "primary" | "backup";
  capacityTPerMonth: number;
  leadDays20ft: number;        // days to produce a 20ft (site: 10)
  leadDays40ft: number;        // days to produce a 40ft (site: 14)
  packingDays: number;         // site: packing 3-6 days
  reliability: number;         // 0..1 share of orders delivered on time and in spec
  paymentTerms: string;        // free text; unknown until you enter it
  active: boolean;
  contact?: string;            // who to call or write to
  phone?: string;
  email?: string;
  notes?: string;
  rest?: "in" | "add";         // the 14 days charcoal must rest before packing: already in the days above, or to be added. Unknown until you say so
}

/** One sellable grade with your buyer price list and your supplier price. */
export interface Product {
  id: string;
  category: Category;
  name: string;                // grade name
  spec: string;
  packing: string;
  variety?: string;            // shown after the type in content headlines, e.g. Halaban
  listPriceUsdT: number;       // buyer price, FOB Central Java
  listPriceAltUsdT?: number;   // e.g. shisha with +1 kg inner box
  altLabel?: string;
  supplierId: string;
  backupSupplierId?: string;
  supplierPriceUsdT: number;   // what you pay the supplier (master box)
  supplierPriceAltUsdT?: number; // supplier price for the inner-box variant
  supplierNote?: string;
}

export interface ParsedRfq {
  category: Category | null;
  otherCategories?: Category[];     // more products asked in the same message ("hardwood and shisha")
  bbqUnspecified?: boolean;         // "BBQ / mangal charcoal" without saying coconut shell, hardwood or sawdust
  productId: string | null;
  gradeText: string | null;
  qtyT: number | null;
  container: "20ft" | "40ft" | null;
  incoterm: Incoterm | null;
  destination: string | null;
  country: string | null;
  targetPriceUsdT: number | null;
  packaging: string | null;
  deadline: string | null;
  buyerName: string | null;
  missing: string[];
  warnings: string[];
}

export interface Inquiry {
  id: string;
  raw: string;
  createdAt: string;
  parsed: ParsedRfq;
  status: "new" | "quoted" | "won" | "lost";
  leadId?: string;             // the lead this inquiry belongs to (agents/registry.ts)
  source?: { channel: string; from?: string; messageId?: string; phoneHash?: string; phoneEnc?: string };   // from is masked; phoneEnc is sealed (see contacts.ts)
  ai?: { usedModel: boolean; filledByModel: string[]; conflicts: string[]; flags: string[]; trust: number; trusted: boolean };
  read?: { lang?: string; english?: string; byModel: boolean };
  opener?: { id: string; label: string; source: string; productFromOpener?: boolean };   // the pre-filled ad or form text this lead started with (leads/openers.ts)              // the reader model's language and English translation (leads/read.ts)
  clarify?: { needed: boolean; missing: string[]; questions: string[]; questionsEn: string[]; lang?: string; fixedBy?: string };   // "Needs clarification": no quote until product and quantity are known
}

export interface Order {
  id: string;
  buyer: string;
  buyerId?: string;            // the buyer profile, when known
  inquiryId?: string;          // the inquiry the order came from
  leadId?: string;             // the lead this order belongs to (agents/registry.ts)
  country: string;
  destination: string;
  productId: string;
  category: Category;
  qtyT: number;
  container: "20ft" | "40ft";
  incoterm: Incoterm;
  priceUsdT: number;
  dpPercent: number;
  deadline: string;          // latest shipment date (ISO)
  status: "confirmed" | "sourcing" | "production" | "ready" | "shipped" | "closed";
  supplierId: string;
  poStatus: "none" | "sent" | "confirmed";
  readyDate?: string;
}

export interface Shipment {
  id: string;
  orderId: string;
  carrier: string;
  vessel: string;
  closing: string;
  etd: string;
  eta: string;
  status: "booked" | "docs" | "gated-in" | "sailed" | "arrived";
  docsDone: string[];
  blNo?: string;               // set when the owner accepts the checked B/L (agents/blcheck.ts)
}

export interface Invoice {
  id: string;
  orderId: string;
  kind: "DP" | "Balance";
  amountUsd: number;
  due: string;
  paid: boolean;
}

export interface Channel {
  id: string;
  name: string;
  spendUsd: number;
  spendIdr?: number;           // as the owner typed it; spendUsd follows from it
  qualifiedRfqs: number;
}

export interface Settings {
  maxDiscountPct: number;      // most you will concede off the list price in negotiation
  minMarkupPct: number;        // never sell below supplier price + this markup
  bagKg: number;
  largeOrderContainers40ft: number;   // an order of at least this many 40ft containers (N x 25 t) is LARGE and needs a second confirmation
  idrPerUsd: number;           // used for supplier quotes given in IDR
  priorityMarkets: string[];
  verifiedClaims: string[];
  routines?: Partial<Record<string, { on: boolean; time: string }>>;   // daily routine schedule (see lib/routines.ts); missing entries use the defaults
  content?: import("./content/types").ContentSettings;                  // content studio schedule, platforms, languages, seasons (see lib/content/plan.ts)
  leadsBot?: import("./telegram-core").BotSlot;                         // the Leads Telegram bot: paired chat, one-time pairing code, polling offset
  aiPausedUntil?: string;
  paused?: { at: string; by: string };                                    // the owner pressed Pause on the first page: nothing new starts by itself until he presses Go on
  waGreet?: import("./leads/greet").GreetSettings;                        // the automatic first WhatsApp reply: on/off and the wording approved per language
  openers?: import("./leads/openers").Opener[];                          // the owner's own pre-filled ad and form openers (Settings)                                               // the model is paused (owner-approved Division 7 repair); calls fall back to rules
  opsBot?: import("./ops/bot").OpsSlot;                                 // the Operations Telegram bot: paired chat, mute, what was already sent
  contactPasskey?: import("./contacts").Passkey;                         // shows full buyer phone numbers on the Customers page (scrypt hash only)
}

export interface Proposal {
  id: string;
  agent: string;
  title: string;
  summary: string;
  detail?: string;
  action: { type: string; data: unknown };
  level: 2 | 3 | 4;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  decidedAt?: string;
  large?: boolean;             // large order: approving needs an explicit second confirmation
  reason?: { code: import("./feedback-shared").RejectCode; text?: string };   // why the owner rejected it
  editedFrom?: string;         // the agent's text before the owner edited and approved it
  redraftOf?: string;          // this proposal is the one redraft of a rejected one
  redraftId?: string;          // the redraft made after this proposal was rejected
  redraftNote?: string;        // why no redraft was made, or what the redraft changed
  byHand?: { state: "open" | "sent" | "dropped"; at?: string; renewed?: string /* KCMAS wrote the text again after the yes, on this day */ };   // an approved letter the owner sends himself: still to do, done, or no longer wanted
}

export interface AuditEntry {
  t: string;
  actor: string;
  event: string;
  detail: string;
  prev: string;
  hash: string;
}

export interface Lead {
  id: string;
  companyName: string;
  legalName?: string;
  country: string;
  website?: string;
  type: "importer" | "distributor" | "wholesaler" | "manufacturer" | "retailer" | "unknown";
  contactName?: string;
  contactTitle?: string;
  email?: string;
  linkedinUrl?: string;
  notes: string;
  source: string;                     // "import", "web search", "sample", ...
  status: "new" | "verified" | "contacted" | "replied" | "rfq" | "won" | "lost" | "skip";
  score: number;
  tier: "A" | "B" | "C";
  reasons: string[];
  flags: string[];
  verification?: { checkedAt: string; found: boolean; error?: boolean; lei?: string; legalName?: string; country?: string; entityStatus?: string; matchPct?: number; note?: string };
  scan?: { checkedAt: string; ok: boolean; title?: string; description?: string; emails: string[]; terms: string[]; note?: string };
  outreach: { step: number; at: string; mail?: string /* sent by KCMAS itself */; by?: "owner"; seen?: { id: string; to: string; subject: string } /* found under Sent in the mailbox */; answer?: import("./sales/types").OutMail["answer"] /* to a letter he sent himself */ }[];   // only letters that are out
  nextAction?: string;                // ISO date
  prospect?: import("./sales/types").Prospect;   // found by the buyer researcher: the claim, its source and whether the page confirms it
  lookedForMail?: string;             // when KCMAS last searched their website for an address
  createdAt: string;
}

export interface AgentEvent { id: string; t: string; type: string; source: string; data: Record<string, unknown>; handledBy: string[]; notices: string[] }

export interface BuyerProfile {
  id: string; code?: string; hotNoticedOn?: string; name: string; channels: string[]; contact?: string; languages: string[]; firstSeen: string; lastSeen: string;
  stage: "new" | "engaged" | "quoted" | "won" | "lost" | "repeat";
  intent: { level: "hot" | "warm" | "cold"; score: number; reasons: string[] };
  interest?: { level: import("./leads/interest").Interest; reasons: string[] };   // five-level buying interest from the conversation (leads/interest.ts)
  interests: { categories: Record<string, number>; products: Record<string, number>; qtyT: number[]; destinations: Record<string, number>; incoterms: Record<string, number>; packaging: Record<string, number>; targetVsListPct: number[] };
  counts: { inquiries: number; quotes: number; orders: number; won: number; lost: number };
  flags: string[]; trust: number | null;
  timeline: { t: string; type: string; ref?: string; note: string }[];
  followups?: { t: string; kind: string; decision: "approved" | "rejected"; inquiryId?: string }[];   // follow-up drafts the owner decided on
  suggestion?: { t: string; text: string };   // the last reply the Leads bot suggested, compared with what the owner actually sent
  doNotContact?: boolean;       // owner stopped follow-ups for this buyer
  greetedAt?: string; greetError?: string;   // the automatic first WhatsApp reply (leads/greet.ts): when it went out, or why it failed
  alias?: string;               // the name they use on WhatsApp
  phone?: import("./contacts").SealedPhone;   // WhatsApp number: masked for display, hash for matching, sealed for the owner (see contacts.ts)
  country?: string;             // from the phone's country code (display and language hint only)
  thread?: import("./leads/conversation").ThreadMsg[];   // the conversation both ways (buyer messages and what the owner sent), newest last, capped
  signals?: import("./leads/conversation").Signal[];     // what the buyer's own words say (asks for a proforma, finds it too expensive, ...): points with reasons
  deal?: import("./leads/conversation").Deal;            // where the conversation stands, set from the messages with a stated reason
}

export interface Store {
  version: number;
  freightRates?: import("./agents/freight").FreightRate[];   // dated forwarder quotes (freight rate memory)
  events?: AgentEvent[];                        // agent-to-agent activity feed (see agents/bus.ts)
  buyers?: Record<string, BuyerProfile>;        // customer memory (see agents/customer.ts)
  shipmentDecisions?: Record<string, string>;   // last recommended roll-over action per shipment
  rev?: number;                // revision for optimistic locking (see store.ts)
  examples?: "kept" | "removed";              // the shipped example records: kept on purpose (tests, trying things out), or taken out (demo.ts)
  contentAssets?: import("./content/types").ContentAsset[];   // photo, video and music library for content (files under data/media)
  contentDays?: import("./content/types").ContentDay[];       // one content plan per day: brief, versions, reviews, decision
  reliability?: import("./agents/reliability").ReliabilityState;   // Division 7: last check, findings, what was already reported
  leadRecords?: Record<string, import("./agents/registry").LeadRecord>;   // one record per lead, inbound and outbound, with one ID used everywhere
  ads?: import("./agents/ads").AdData;            // ad results imported from Ads Manager and Google Ads exports (agents/ads.ts)
  feedback?: import("./feedback").Feedback[];   // owner's reasons, edits and changes to suggestions, per agent
  agentRules?: import("./feedback").AgentRule[]; // rules learned from that feedback; active only once the owner confirms
  routineRuns?: Record<string, string>;         // last local day (YYYY-MM-DD) each daily routine ran, so it runs once per day
  wa?: { seen: string[]; sent: string[]; lastIn?: string; lastError?: string; no?: string[] /* numbers that are not buyers, as codes */; own?: string /* our own business number, digits */; historyAt?: string };   // WhatsApp ids already handled (Meta retries) and sent by the app (to skip their echoes)
  vessels?: Record<string, import("./agents/vessel").VesselTrack>;   // per shipment id: the vessel it sails on and its AIS positions (agents/vessel.ts)
  blChecks?: Record<string, import("./agents/blcheck").BlCheck>;      // per shipment id: the last B/L draft checked against the order
  sales?: import("./sales/types").SalesData;                         // workstream 2: prospecting runs, autopilot, the day's plan (lib/sales)
  market?: import("./market/watch").WatchData;                          // Market watch: what the owner or the weekly check changed about a note
  command?: { chat: import("./command/state").ChatLine[] };            // the talk with the Orchestrator on the first page, newest last
  platform?: import("./platform/history").PlatformData;              // workstream 6: scorecard history, models per role, weekly reports
  leads: Lead[];
  suppliers: Supplier[];
  products: Product[];
  inquiries: Inquiry[];
  orders: Order[];
  shipments: Shipment[];
  invoices: Invoice[];
  channels: Channel[];
  settings: Settings;
  proposals: Proposal[];
  audit: AuditEntry[];
  today: string;
}
