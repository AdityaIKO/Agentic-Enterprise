import { test } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { netCode, patient, PATIENCE, whyClosed } from "./reach";

test("slow network: every address gets five seconds instead of a quarter of one", () => {
  const before = net.getDefaultAutoSelectFamilyAttemptTimeout(); patient(); assert.equal(net.getDefaultAutoSelectFamilyAttemptTimeout(), PATIENCE); assert.ok(PATIENCE > before); net.setDefaultAutoSelectFamilyAttemptTimeout(before);
});
test("a call that failed: network problems are told from answers of the service", () => {
  const f = (cause: unknown) => Object.assign(new TypeError("fetch failed"), { cause });
  assert.equal(netCode(f({ code: "ENOTFOUND" })), "ENOTFOUND"); assert.equal(netCode(f({ errors: [{ code: "ETIMEDOUT" }] })), "ETIMEDOUT"); assert.equal(netCode(f(undefined)), "no answer"); assert.equal(netCode(new DOMException("The operation was aborted due to timeout", "TimeoutError")), "ETIMEDOUT"); assert.equal(netCode(new Error("Invalid OAuth access token")), undefined);
});
test("why it did not answer: a closed network, no internet, or a network that looks inside", async () => {
  const real = globalThis.fetch; try {
    globalThis.fetch = (async () => new Response("", { status: 301 })) as typeof fetch; assert.match(await whyClosed("Facebook", "ETIMEDOUT"), /internet works.*does not let your Mac reach Facebook \(ETIMEDOUT\).*hotspot/); assert.match(await whyClosed("Facebook", "SELF_SIGNED_CERT_IN_CHAIN"), /opens the secure connection/);
    globalThis.fetch = (async () => { throw new TypeError("fetch failed"); }) as typeof fetch; assert.match(await whyClosed("Facebook", "ENOTFOUND"), /no internet connection/);
  } finally { globalThis.fetch = real; }
});
