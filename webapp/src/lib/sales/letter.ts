/** An outreach message the way it will leave: to whom, the subject line, the text, and which button takes it there. The subject is its own field in the
 *  mail, never part of the text. KCMAS does not send it: after the owner's yes it opens filled in, in his own Gmail or next to the company's form. */
import type { Lead, Proposal, Store } from "../types";
import { mailNote, marketOf } from "./markets";

export interface Letter { way: "gmail" | "form" | "linkedin" | "none"; to: string; note?: string; ask?: string /* the rule of the country when a call has to come first */; subject: string; body: string; href?: string; place?: string /* the last line KCMAS adds */; wrong?: string; send?: { from: string; no?: string; need: { agreed?: string; seen?: string }; here?: string; there?: string } /* only with a mailbox */ }
/** The company as one would write to it: without what the researcher noted in brackets, such as "(imprint: ...)" or "(SAMPLE)". */
export const plainCompany = (name: string): string => name.replace(/\s*\((?:[^()]*:[^()]*|(?:imprint|impressum|legal(?:ly)?|brand|formerly|former|aka|a\.k\.a\.?|trading as|t\/a|operated by|owned by|part of|sample|by|now)\b[^()]*)\)/gi, "").replace(/\s{2,}/g, " ").trim() || name;
export const splitLetter = (detail: string): { subject: string; body: string } | null => { const m = detail.match(/^Subject:[ \t]*(.*)\r?\n+([\s\S]*)$/); return m ? { subject: m[1].trim(), body: m[2].trim() } : null; };
export const joinLetter = (subject: string, body: string) => `Subject: ${subject.replace(/\s+/g, " ").trim()}\n\n${body.trim()}`;
const web = (u?: string) => { if (!u) return undefined; try { const x = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`); return /^https?:$/.test(x.protocol) ? x.toString() : undefined; } catch { return undefined; } };

/** Gmail with everything filled in. Too long for an address: the text is left out and pasted. */
export function gmailLink(to: string, subject: string, body: string, max = 7500): string { const head = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}`, full = `${head}&body=${encodeURIComponent(body)}`; return full.length <= max ? full : head; }

export function letterFor(l: Lead, detail: string): Letter | null {
  const t = splitLetter(detail); if (!t) return null; const ask = marketOf(l.country)?.mail === "consent" ? mailNote(l.country) : undefined, site = web(l.website), li = web(l.linkedinUrl);
  if (l.email) return { way: "gmail", to: l.email, note: l.prospect && !l.prospect.emailSeen ? "Not seen on their own site: check the address first." : undefined, ask, ...t, href: gmailLink(l.email, t.subject, t.body) };
  if (site) return { way: "form", to: `the contact form on ${new URL(site).hostname.replace(/^www\./, "")}`, note: "No e-mail address was found.", ask, ...t, href: site };
  if (li) return { way: "linkedin", to: "their LinkedIn page", ask, ...t, href: li };
  return { way: "none", to: "no address yet", note: "Add an e-mail or a website on the lead's page.", ask, ...t };
}
/** The letter behind a proposal, when it is one. */
export function letterOf(s: Pick<Store, "leads">, p: Proposal): Letter | undefined {
  if (p.action.type !== "send_outreach" || !p.detail) return undefined; const l = s.leads.find((x) => x.id === (p.action.data as { leadId?: string }).leadId); return (l && letterFor(l, p.detail)) || undefined;
}
/** Once after the update: company names that carry a researcher's remark in brackets are cleaned, also in letters that still wait. Returns how many. */
export function tidyNames(s: Store): number {
  let n = 0;
  for (const l of s.leads) {
    const old = l.companyName, plain = plainCompany(old); if (plain === old || l.source === "sample") continue; n++; l.companyName = plain; const inside = old.match(/\((?:imprint|impressum|legal(?:ly)?(?: name)?)\s*:\s*([^()]+)\)/i)?.[1]?.trim(); if (inside && !l.legalName) l.legalName = inside;
    for (const p of s.proposals) if (p.status === "pending" && (p.action.data as { leadId?: string })?.leadId === l.id) { p.title = p.title.replaceAll(old, plain); if (p.detail) p.detail = p.detail.replaceAll(old, plain); }
    for (const r of Object.values(s.leadRecords ?? {})) if (r.prospectId === l.id) r.name = r.name.replaceAll(old, plain);
  }
  return n;
}
