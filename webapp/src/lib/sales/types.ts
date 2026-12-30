/** Workstream 2's own data (store key "sales"): prospecting runs and what the autopilot may prepare. */
import type { Category } from "../types";

export interface Arm { market: string; category: Category; angle: string }
export interface ProspectRun { id: string; t: string; arm: Arm; found: number; kept: string[]; rejected: { name: string; why: string }[]; drafts: number; seconds: number; by: string; note?: string }
export interface ProspectSettings { on: boolean; time: string; searches: number; drafts: number; markets?: string[] }   // markets: only these; empty = KCMAS chooses
export interface AutopilotSettings { quotes: boolean; orders: boolean; reminders: boolean; outreach: boolean }
export interface SalesData { prospecting?: { settings?: Partial<ProspectSettings>; runs: ProspectRun[]; lastDate?: string }; autopilot?: Partial<AutopilotSettings>; since?: string; stands?: number /* who counts as contacted was put right once (stand.ts) */; letters?: number /* the waiting letters were checked against this version of the rules */; outbox?: OutMail[]; never?: string[] /* addresses and companies that said no: never written to again */; inbox?: { at?: string; seen: string[]; error?: string; places?: import("../mail/box").Place[] /* what could be read last time; not there before Sent and Spam were read too */ } }
/** One letter KCMAS sends from its own mailbox. unsure: the line broke while sending; it is never sent again by itself. */
export interface OutMail { id: string; proposalId: string; leadId: string; step: 1 | 2 | 3; to: string; subject: string; body: string; at: string /* planned */; status: "waiting" | "sending" | "sent" | "unsure" | "failed" | "stopped"; now?: boolean; sentAt?: string; messageId?: string; ref?: string; error?: string; tries?: number; nocopy?: boolean; ask?: { agreed?: boolean; seen?: boolean }; answer?: { at: string; kind: "reply" | "no" | "bounce"; text?: string; spam?: boolean /* it lay in the Spam folder */ } }   // since: when the autopilot first ran here; older inquiries were handled by hand

/** What the buyer researcher found about a prospect, kept on the lead so every claim can be opened and checked. */
export interface Prospect { runId: string; arm: Arm; evidence: string; evidenceUrl: string; seen: "confirmed" | "not found" | "not reachable"; emailSeen?: boolean; fit?: "strong" | "possible" | "weak"; reviewer?: string }
