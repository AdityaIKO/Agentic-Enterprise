import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { X509Certificate } from "node:crypto";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import tls from "node:tls";
import { isCertError, isGap, missingLinks, net, tlsFor, withLinks } from "./chain";

/** A root, one in between and a server certificate, made on the spot: no key lies in the repository. */
function makeCerts() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "chain-")), f = (n: string) => path.join(d, n), run = (...a: string[]) => execFileSync("openssl", a, { stdio: "ignore", cwd: d });
  fs.writeFileSync(f("ext"), "[ca]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n[leaf]\nbasicConstraints=critical,CA:FALSE\nsubjectAltName=DNS:localhost\nauthorityInfoAccess=caIssuers;URI:http://mid.kcmas-certs.com/mid.der\n[req]\ndistinguished_name=dn\n[dn]\n");
  const key = (n: string) => run("ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", `${n}.key`), root = (n: string, cn: string) => { key(n); run("req", "-new", "-x509", "-config", "ext", "-extensions", "ca", "-key", `${n}.key`, "-subj", `/CN=${cn}`, "-days", "30", "-out", `${n}.pem`); };
  const sign = (n: string, cn: string, by: string, ext: string) => { key(n); run("req", "-new", "-config", "ext", "-key", `${n}.key`, "-subj", `/CN=${cn}`, "-out", `${n}.csr`); run("x509", "-req", "-in", `${n}.csr`, "-CA", `${by}.pem`, "-CAkey", `${by}.key`, "-CAcreateserial", "-days", "30", "-extfile", "ext", "-extensions", ext, "-out", `${n}.pem`); };
  root("root", "Test Root"); sign("mid", "Test Middle", "root", "ca"); sign("leaf", "localhost", "mid", "leaf"); root("fake", "Test Middle"); const get = (n: string) => fs.readFileSync(f(n), "utf8"); const all = { root: get("root.pem"), mid: get("mid.pem"), leaf: get("leaf.pem"), key: get("leaf.key"), fake: get("fake.pem") }; fs.rmSync(d, { recursive: true, force: true }); return all;
}
const has = (() => { try { execFileSync("openssl", ["version"], { stdio: "ignore" }); return true; } catch { return false; } })();

test("a mail server that forgets the certificate in between: it is fetched, and everything stays as strict", { skip: has ? false : "no openssl here" }, async () => {
  const c = makeCerts(), before = { ...net }, srv = tls.createServer({ cert: c.leaf, key: c.key }, (s) => { s.on("error", () => undefined); s.end("* OK\r\n"); }); srv.on("tlsClientError", () => undefined); await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok)); const at = { host: "localhost", port: (srv.address() as AddressInfo).port }; let asked: string[] = [];
  const open = (servername = "localhost") => new Promise<string>((ok, no) => { const s = tls.connect({ ...at, servername, ...(tlsFor(at).ca ? tlsFor(at) : { ca: [c.root] }) }, () => { ok(s.authorized ? "checked" : "open"); s.destroy(); }); s.on("error", no); }), der = (pem: string) => async (u: string) => { asked.push(u); return Buffer.from(new X509Certificate(pem).raw); };
  try {
    await assert.rejects(open(), (e) => isGap(e) && isCertError(e), "the fault as Node reports it"); net.roots = () => [c.root];
    net.get = der(c.fake); assert.equal(await missingLinks(at.host, at.port), null, "one that only has the same name"); await assert.rejects(withLinks(at, open), isGap); assert.deepEqual(tlsFor(at), {});
    net.get = async () => { throw new Error("no internet"); }; await assert.rejects(withLinks(at, open), isGap, "nothing fetched: refused as before");
    net.get = async () => Buffer.from("<html>please sign in to this Wi-Fi</html>"); await assert.rejects(withLinks(at, open), isGap);
    net.get = der(c.mid); net.roots = () => [c.fake]; assert.equal(await missingLinks(at.host, at.port), null, "it leads to nobody we trust"); await assert.rejects(withLinks(at, open), isGap);
    net.roots = () => [c.root]; asked = []; assert.equal(await withLinks(at, open), "checked"); assert.deepEqual(asked, ["http://mid.kcmas-certs.com/mid.der"]); assert.equal(await withLinks(at, open), "checked"); assert.equal(asked.length, 1, "fetched once");
    await assert.rejects(open("mail.example.com"), (e) => !isGap(e) && isCertError(e), "another name is still refused");
  } finally { Object.assign(net, before); srv.close(); }
});

test("a certificate is only fetched from a public address, and other faults are not touched", async () => {
  for (const u of ["http://localhost/x.der", "http://127.0.0.1/x.der", "http://192.168.1.1/x.der", "file:///etc/passwd", "http://router.local/x"]) await assert.rejects(net.get(u), /not a public address/, u);
  let n = 0; await assert.rejects(withLinks({ host: "h", port: 1 }, async () => { n++; throw Object.assign(new Error("Invalid login"), { code: "EAUTH" }); }), /Invalid login/); assert.equal(n, 1); assert.ok(!isCertError({ code: "EAUTH", message: "Invalid login" })); assert.ok(isCertError({ code: "CERT_HAS_EXPIRED", message: "certificate has expired" }));
});
