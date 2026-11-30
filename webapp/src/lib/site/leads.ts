/** Leads from krakacoal.com (the quotation form and the chat widget) into KCMAS's lead registry, through the same door as WhatsApp messages,
 *  so a buyer who fills the form and later writes on WhatsApp is one lead. A lead with no phone number is counted but not filed (the registry keys on the number). */
import type { Store } from "../types";
import { logLeadMessage } from "../agents/leadin";
import { audit } from "../store";
import { platform } from "../platform/history";
import type { SiteFormLead, SiteChatLead } from "./client";

export interface SiteData { seen?: string[]; lastSync?: string; noPhone?: number; drafts?: BlogDraft[]; blog?: { on: boolean; day: number; time: string } }
export interface BlogDraft { id: string; t: string; topic: string; title: string; slug: string; metaDescription: string; body: string; flags: string[]; proposalId?: string; status: "proposed" | "posting" | "posted" | "rejected" | "failed"; url?: string; articleId?: string; error?: string }
export const siteData = (s: Store): SiteData => (platform(s).site ??= {});      // under workstream 6's store key (CONTRACTS.md, contract 5)

const phoneOf = (x?: string) => { const d = (x ?? "").replace(/[^\d+]/g, ""); return d.replace(/\D/g, "").length >= 8 ? d : null; };
export function formText(l: SiteFormLead) {
  return ["Website quotation form (krakacoal.com).", `Name: ${l.name}`, l.company && `Company: ${l.company}`, `Destination: ${l.country}`, l.grade && `Grade: ${l.grade}`, l.volume && `Volume: ${l.volume}`, l.email && "Email given on the form.", l.message && `Message: ${l.message}`].filter(Boolean).join("\n");
}
export function chatText(l: SiteChatLead) {
  const said = (l.turns ?? []).filter((t) => t.role === "user").map((t) => t.text).join("\n").slice(0, 3000);
  return ["Website chat (krakacoal.com).", `Name: ${l.name}`, `Destination: ${l.country}`, said && `They wrote:\n${said}`].filter(Boolean).join("\n");
}

/** Files the leads not seen before. Returns how many were filed and how many had no phone number. */
export async function fileSiteLeads(s: Store, form: SiteFormLead[], chat: SiteChatLead[]): Promise<{ filed: number; noPhone: number }> {
  const d = siteData(s), seen = new Set(d.seen ?? []); let filed = 0, noPhone = 0;
  const items = [...form.map((l) => ({ key: `form:${l.id}`, phone: phoneOf(l.whatsapp), text: formText(l), at: l.createdAt ?? undefined })), ...chat.map((l) => ({ key: `chat:${l.id}`, phone: phoneOf(l.contact), text: chatText(l), at: l.createdAt ?? undefined }))]
    .filter((x) => !seen.has(x.key)).sort((a, b) => (a.at ?? "").localeCompare(b.at ?? ""));
  for (const x of items) {
    seen.add(x.key);
    if (!x.phone) { noPhone++; continue; }
    const r = await logLeadMessage(s, x.phone, x.text, { channel: "web-form", at: x.at, force: "inquiry" });
    if (r.kind === "error") audit(s, "Lead registry", "site.lead_error", `${x.key}: ${r.error}`); else filed++;
  }
  d.seen = [...seen].slice(-3000); d.lastSync = new Date().toISOString(); d.noPhone = (d.noPhone ?? 0) + noPhone;
  if (filed || noPhone) audit(s, "Lead registry", "site.leads", `${filed} website lead(s) filed${noPhone ? `, ${noPhone} without a phone number (see the website admin)` : ""}`);
  return { filed, noPhone };
}
