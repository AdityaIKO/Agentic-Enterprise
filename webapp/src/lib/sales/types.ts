/** Workstream 2's own data (store key "sales"): prospecting runs and what the autopilot may prepare. */
import type { Category } from "../types";

export interface Arm { market: string; category: Category; angle: string }
export interface ProspectRun { id: string; t: string; arm: Arm; found: number; kept: string[]; rejected: { name: string; why: string }[]; drafts: number; seconds: number; by: string; note?: string }
export interface ProspectSettings { on: boolean; time: string; searches: number; drafts: number; markets?: string[] }   // markets: only these; empty = KCMAS chooses
export interface AutopilotSettings { quotes: boolean; orders: boolean; reminders: boolean; outreach: boolean }
export interface SalesData { prospecting?: { settings?: Partial<ProspectSettings>; runs: ProspectRun[]; lastDate?: string }; autopilot?: Partial<AutopilotSettings>; since?: string; letters?: number /* the waiting letters were checked against this version of the rules */ }   // since: when the autopilot first ran here; older inquiries were handled by hand

/** What the buyer researcher found about a prospect, kept on the lead so every claim can be opened and checked. */
export interface Prospect { runId: string; arm: Arm; evidence: string; evidenceUrl: string; seen: "confirmed" | "not found" | "not reachable"; emailSeen?: boolean; fit?: "strong" | "possible" | "weak"; reviewer?: string }
