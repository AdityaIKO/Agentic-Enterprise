/** Some mail servers send their own certificate and forget the one in between, which links it to a root this computer trusts. The mail app of a Mac
 *  fetches the missing one from the address written in the certificate; Node refuses ("unable to verify the first certificate"). This fetches it too,
 *  and is as strict as before: each fetched certificate must have signed the one below it, the last one must be signed by a root that is trusted here
 *  already, and the real connection is then checked in full (name, dates, signatures) before any password is sent. Nothing is switched off. */
import { X509Certificate } from "node:crypto";
import tls from "node:tls";
import { publicUrl } from "../sales/prospect";

export const isGap = (e: unknown) => { const x = e as { code?: string; message?: string }; return x?.code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" || /unable to verify the first certificate/i.test(x?.message ?? ""); };
/** Any failed check of who the server is: then no password was sent on that line. */
export const isCertError = (e: unknown) => { const x = e as { code?: string; message?: string }; return isGap(e) || /CERT|ALTNAME|LEAF_SIGNATURE|ISSUER/.test(x?.code ?? "") || /certificate|altnames/i.test(x?.message ?? ""); };

const download = async (url: string): Promise<Buffer> => {
  if (!publicUrl(url)) throw new Error("not a public address"); const r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`answer ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer()); if (b.length > 20_000) throw new Error("too large for a certificate"); return b;
};
/** For the tests: what counts as trusted, and where a certificate comes from. */
export const net = { roots: (): string[] => [...new Set([...tls.rootCertificates, ...(typeof tls.getCACertificates === "function" ? tls.getCACertificates("default") : [])])], get: download };

/** Only looks at the certificate the server shows. Nothing is sent on this line, so it may come up without a check. */
const shown = (host: string, port: number) => new Promise<X509Certificate>((ok, no) => {
  const c = tls.connect({ host, port, servername: host, rejectUnauthorized: false }, () => { const x = c.getPeerX509Certificate(); c.destroy(); if (x) ok(x); else no(new Error("no certificate")); });
  c.setTimeout(15_000, () => c.destroy(new Error("timeout"))); c.on("error", no);
});
const signedBy = (x: X509Certificate, by: X509Certificate) => { try { return by.ca && x.checkIssued(by) && x.verify(by.publicKey); } catch { return false; } };

/** The certificates that are missing between the server and a trusted root, or null when there is no such honest way up. */
export async function missingLinks(host: string, port: number): Promise<string[] | null> {
  const roots = net.roots().flatMap((p) => { try { return [new X509Certificate(p)]; } catch { return []; } }), out: string[] = []; let at = await shown(host, port);
  for (let i = 0; i < 4; i++) {
    if (roots.some((r) => signedBy(at, r))) return out.length ? out : null; const url = at.infoAccess?.match(/CA Issuers - URI:"?(https?:\/\/[^\s"]+)/i)?.[1]; if (!url) return null;
    const up = new X509Certificate(await net.get(url)); if (up.subject === up.issuer || !signedBy(at, up)) return null; out.push(up.toString()); at = up;
  }
  return null;
}

const found = new Map<string, string[]>(), key = (s: { host: string; port: number }) => `${s.host}:${s.port}`;
/** Options for the connection: empty unless this server once turned out to have a gap. */
export const tlsFor = (s: { host: string; port: number }): { ca?: string[] } => { const x = found.get(key(s)); return x ? { ca: [...net.roots(), ...x] } : {}; };
/** Opens a connection; when only a certificate in between is missing, it is looked for and the connection is tried once more. open() must not have sent
 *  anything that matters before the certificate was checked. */
export async function withLinks<T>(s: { host: string; port: number }, open: () => Promise<T>): Promise<T> {
  try { return await open(); } catch (e) { if (!isGap(e)) throw e; const x = await missingLinks(s.host, s.port).catch(() => null); if (!x) throw e; found.set(key(s), x); return open(); }
}
