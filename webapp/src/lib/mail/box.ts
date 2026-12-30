/** The mailbox KCMAS writes from: sends one letter over SMTP, keeps a copy in "Sent", and reads over IMAP who answered and whom the owner wrote to himself. On the server only. The address and
 *  password come from webapp/.env (npm run mail:setup); they are never logged or shown. Only plain text goes out: no pictures, no links that count opens. */
import crypto from "node:crypto";
import dns from "node:dns/promises";
import { tlsFor, withLinks } from "./chain";

export interface Box { user: string; password: string; name: string; place: string /* last line of a letter; empty = the letter ends with the company and its website */; postal: boolean /* the owner gave a full postal address */; smtp: { host: string; port: number }; imap: { host: string; port: number } }
/** The password is kept as b64:…, because .env cuts or changes signs such as # and $. A plain one works too. */
export const packSecret = (v: string) => `b64:${Buffer.from(v, "utf8").toString("base64")}`;
const openSecret = (v: string) => (v.startsWith("b64:") ? Buffer.from(v.slice(4), "base64").toString("utf8") : v);
const server = (v: string | undefined, port: number) => { const m = v?.trim().match(/^([a-z0-9.-]+)(?::(\d{2,5}))?$/i); return m ? { host: m[1], port: m[2] ? +m[2] : port } : undefined; };
export function boxConfig(env: Record<string, string | undefined> = process.env): Box | null {
  const smtp = server(env.MAIL_SMTP, 465), imap = server(env.MAIL_IMAP, 993), user = env.MAIL_USER?.trim().toLowerCase(); if (!smtp || !imap || !user || !env.MAIL_PASSWORD || !isAddress(user)) return null;
  return { user, password: openSecret(env.MAIL_PASSWORD), name: env.MAIL_NAME?.trim() || "KrakaCoal", place: env.MAIL_PLACE?.trim() ?? "", postal: !!env.MAIL_PLACE?.trim(), smtp, imap };
}
export const isAddress = (a: string) => /^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(a) && a.length < 200 && !a.includes("..");
export const domainOfMail = (a: string) => a.split("@")[1]?.toLowerCase() ?? "";
/** Mailboxes anybody can open: the part after the @ says nothing about the company. */
export const FREE = /^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|aol|gmx|web|t-online|freenet|mail|proton|protonmail|yandex|qq|163|naver|daum|hanmail)\.[a-z.]+$/i;

/** refused: the mail server said no, nothing went out. later: nothing went out, try again. unsure: the line broke while sending, so it may have gone out. */
export class MailError extends Error { constructor(message: string, public kind: "refused" | "later" | "unsure") { super(message); } }
export interface OutLetter { to: string; subject: string; text: string; ref?: string }
const clean = (t: string) => t.replace(/[\r\n]+/g, " ").trim();
export const newId = (from: string) => `<${crypto.randomUUID()}@${domainOfMail(from)}>`;

const transport = async (b: Box) => (await import("nodemailer")).createTransport({ host: b.smtp.host, port: b.smtp.port, secure: ![587, 25, 2525].includes(b.smtp.port), requireTLS: true /* never without encryption */, auth: { user: b.user, pass: b.password }, tls: tlsFor(b.smtp), connectionTimeout: 20_000, greetingTimeout: 20_000, socketTimeout: 60_000 });
/** A connection that is checked and signed in. Nothing of a letter is sent here. */
const signedIn = (b: Box) => withLinks(b.smtp, async () => { const t = await transport(b); try { await t.verify(); return t; } catch (e) { t.close(); throw e; } });
/** The finished mail as bytes, so what is kept in "Sent" is exactly what went out. */
export async function build(b: Box, l: OutLetter, id: string, at = new Date()): Promise<Buffer> {
  const t = (await import("nodemailer")).createTransport({ streamTransport: true, buffer: true, newline: "windows" });
  const i = await t.sendMail({ from: { name: b.name, address: b.user }, to: l.to, subject: clean(l.subject), text: l.text.replace(/\r\n/g, "\n"), date: at, messageId: id, ...(l.ref ? { inReplyTo: l.ref, references: [l.ref] } : {}), headers: { "List-Unsubscribe": `<mailto:${b.user}?subject=no>` } });
  return (i as unknown as { message: Buffer }).message;
}
/** Does the login work, without sending anything? */
export async function checkSmtp(b: Box): Promise<void> { (await signedIn(b)).close(); }

/** Sends one letter, once. The error says whether it can have gone out: only a clear no of the server, or a line that never came up, counts as not sent. */
export async function sendLetter(b: Box, l: OutLetter, id: string): Promise<void> {
  if (!isAddress(l.to)) throw new MailError(`${l.to} is not an e-mail address`, "refused"); const raw = await build(b, l, id);
  const t = await signedIn(b).catch((e) => { const x = e as { code?: string; message: string }; throw new MailError(x.code === "EAUTH" ? "The mailbox does not accept the password. Run npm run mail:setup again." : `The mail server cannot be reached (${x.message.slice(0, 120)})`, "later"); });
  try {
    const i = await t.sendMail({ envelope: { from: b.user, to: [l.to] }, raw }); if (i.rejected?.length) throw new MailError(`The mail server refused ${l.to}`, "refused");
  } catch (e) {
    if (e instanceof MailError) throw e; const x = e as { responseCode?: number; code?: string; message: string }, m = clean(x.message).slice(0, 200);
    if (x.responseCode) throw new MailError(x.responseCode >= 500 ? `The mail server refused it: ${m}` : `The mail server wants it later: ${m}`, x.responseCode >= 500 ? "refused" : "later");
    throw new MailError(`The connection broke while sending (${m})`, "unsure");
  } finally { t.close(); }
}

/** Can the address take mail at all? "no" only when the domain itself says so and the lookup is known to work: a Wi-Fi that answers "not found" to
 *  everything must not cost a good address. */
export async function takesMail(address: string, look: Pick<typeof dns, "resolveMx" | "resolve4"> = dns): Promise<"yes" | "no" | "unknown"> {
  const d = domainOfMail(address), none = (e: unknown) => ["ENOTFOUND", "ENODATA"].includes((e as { code?: string }).code ?? "");
  const works = async () => { for (const x of ["gmail.com", "outlook.com"]) { try { if ((await look.resolveMx(x)).length) return true; } catch { /* the next one */ } } return false; };
  try { const mx = await look.resolveMx(d); if (mx.length) return mx.every((x) => !x.exchange || x.exchange === ".") ? "no" : "yes"; } catch (e) { if (!none(e)) return "unknown"; }
  try { if ((await look.resolve4(d)).length) return "yes"; } catch (e) { if (!none(e)) return "unknown"; }
  return (await works()) ? "no" : "unknown";
}

// ---------------------------------------------------------------- reading
/** Which of the owner's folders a mail lies in. */
export type Place = "sent" | "inbox" | "spam";
export interface InMail { place?: Place; to?: string[] /* everybody it went to, for mails under Sent */; id: string; from: string; subject: string; at: string; refs: string[]; auto: boolean; bounce: boolean; text: () => Promise<string> }
type Flow = import("imapflow").ImapFlow;
async function withImap<T>(b: Box, fn: (c: Flow) => Promise<T>): Promise<T> {
  const { ImapFlow } = await import("imapflow"), c = await withLinks(b.imap, async () => { const x = new ImapFlow({ host: b.imap.host, port: b.imap.port, secure: b.imap.port !== 143, doSTARTTLS: b.imap.port === 143 ? true : undefined /* never without encryption */, auth: { user: b.user, pass: b.password }, tls: tlsFor(b.imap), logger: false, connectionTimeout: 20_000, greetingTimeout: 20_000, socketTimeout: 90_000 }); x.on("error", () => { /* the call that runs reports it */ }); await x.connect(); return x; });
  try { return await fn(c); } finally { await c.logout().catch(() => c.close()); }
}
export const checkImap = (b: Box) => withImap(b, async () => undefined);
/** Puts the copy into the folder "Sent" of the mailbox. */
export const keepCopy = (b: Box, l: OutLetter, id: string, at: Date) => withImap(b, async (c) => { const f = (await c.list()).find((x) => x.specialUse === "\\Sent")?.path ?? "Sent"; await c.append(f, await build(b, l, id, at), ["\\Seen"], at); });

interface Part { type?: string; part?: string; childNodes?: Part[] }
const parts = (p?: Part): Part[] => (p ? [p, ...(p.childNodes ?? []).flatMap(parts)] : []);
const untag = (h: string) => h.replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|tr)>/gi, "\n").replace(/<[^>]{0,2000}>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, "\"");
interface Folder { path: string; name?: string; specialUse?: string; flags?: Set<string> }
/** The folders worth a look, in this order: first what the owner sent himself, then the answers. Servers mark them; where one does not, the usual names count. */
export function foldersOf(list: Folder[]): { path: string; place: Place }[] {
  const last = (f: Folder) => (f.name ?? f.path.split(/[./]/).at(-1) ?? "").trim(), open = list.filter((f) => !f.flags?.has("\\Noselect") && !f.flags?.has("\\NonExistent"));
  const pick = (use: string, name: RegExp) => { const all = open.filter((f) => f.specialUse === use || name.test(last(f))); return all.filter((f, i) => all.findIndex((y) => y.path === f.path) === i).slice(0, 3).map((f) => f.path); };
  return [...pick("\\Sent", /^sent([ -]?(items|messages|mail|e-mails))?$/i).map((path) => ({ path, place: "sent" as const })), { path: "INBOX", place: "inbox" as const }, ...pick("\\Junk", /^(junk|spam)([ -]?(e-?mail|mail|items))?$/i).map((path) => ({ path, place: "spam" as const }))];
}
/** What was sent and what came in since a moment, folder by folder. For every mail only the head is read; visit() decides which texts are opened. Nothing is
 *  marked, moved or deleted. Returns the places that could be read; the inbox has to answer, the other two may be missing. */
export const readMail = (b: Box, since: Date, visit: (m: InMail) => Promise<void>): Promise<Place[]> => withImap(b, async (c) => {
  const done = new Set<Place>(); for (const f of foldersOf((await c.list()) as unknown as Folder[])) { try { await readFolder(c, f, since, visit); done.add(f.place); } catch (e) { if (f.place === "inbox" || !c.usable) throw e; } }
  return [...done];
});
async function readFolder(c: Flow, f: { path: string; place: Place }, since: Date, visit: (m: InMail) => Promise<void>): Promise<void> {
  const lock = await c.getMailboxLock(f.path, { readOnly: true }); try {
    const uids = ((await c.search({ since }, { uid: true })) || []).slice(-300); if (!uids.length) return; const heads: { m: InMail; at: number }[] = [];
    for await (const x of c.fetch(uids, { uid: true, envelope: true, internalDate: true, bodyStructure: true, headers: ["references", "in-reply-to", "auto-submitted", "x-autoreply", "x-autorespond", "content-type", "return-path", "precedence", "list-unsubscribe"] }, { uid: true })) {
      const h = (x.headers?.toString("utf8") ?? "").replace(/\r?\n[ \t]+/g, " "), from = (x.envelope?.from?.[0]?.address ?? "").toLowerCase(), all = parts(x.bodyStructure as Part), at = new Date(x.internalDate ?? x.envelope?.date ?? Date.now()), uid = x.uid; if (at < since) continue;
      const bounce = /^(mailer-daemon|postmaster)@/i.test(from) || /content-type:\s*multipart\/report/i.test(h), refs = h.split(/\r?\n/).filter((r) => /^(references|in-reply-to):/i.test(r)).join(" ").match(/<[^<>\s]{3,300}>/g) ?? [], bulk = !refs.length && /precedence:\s*(bulk|list|junk)|list-unsubscribe:/i.test(h);      // a newsletter of a company we wrote to is not an answer
      heads.push({ at: at.getTime(), m: { place: f.place, to: [...(x.envelope?.to ?? []), ...(x.envelope?.cc ?? []), ...(x.envelope?.bcc ?? [])].map((y) => (y.address ?? "").toLowerCase()).filter(Boolean), id: x.envelope?.messageId || `uid-${uid}`, from, subject: (x.envelope?.subject ?? "").slice(0, 200), at: at.toISOString(), refs, auto: bulk || /auto-submitted:\s*auto-(replied|generated)|x-auto(reply|respond)/i.test(h), bounce, text: async () => {
        const want = bounce ? all.filter((p) => /^(text\/plain|message\/delivery-status|text\/rfc822-headers|message\/rfc822)$/i.test(p.type ?? "")).slice(0, 4) : [all.find((p) => /^text\/plain$/i.test(p.type ?? "")) ?? all.find((p) => /^text\/html$/i.test(p.type ?? ""))].filter((p): p is Part => !!p); let out = "";
        for (const p of want.length ? want : [{ part: "1", type: "text/plain" }]) { const d = await c.download(String(uid), p.part ?? "1", { uid: true, maxBytes: 40_000 }); if (!d?.content) continue; let t = ""; for await (const k of d.content) t += k.toString("utf8"); out += `${/html/i.test(p.type ?? "") ? untag(t) : t}\n`; }
        return out.slice(0, 60_000); } } });
    }
    for (const x of heads.sort((p, q) => p.at - q.at)) await visit(x.m);
  } finally { lock.release(); }
}
