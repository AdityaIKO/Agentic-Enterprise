/** Reads a WhatsApp conversation the owner exported from the phone ("Export chat") or copied from WhatsApp Web, in the date styles of iPhone, Android
 *  and the web, also with Indonesian settings (dots in the time). Runs in the browser and on the server; nothing is sent anywhere here. */
export interface ChatLine { t: string; name: string; text: string }
export interface ChatFile { lines: ChatLine[]; names: { name: string; n: number }[]; us?: string; phone?: string; skipped: number }

const D = String.raw`(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})`, T = String.raw`(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*([ap])?\.?\s?m?\.?`;
const BRACKET = new RegExp(String.raw`^\[${D},?\s+${T}\]\s?(.*)$`, "i"), WEB = new RegExp(String.raw`^\[${T},\s*${D}\]\s?(.*)$`, "i"), DASH = new RegExp(String.raw`^${D},?\s+${T}\s+[-–]\s(.*)$`, "i");
const SOFT = /[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, SPACE = /[\u00a0\u202f\u2009]/g;
const MEDIA = /^(?:<?(?:media|image|video|audio|sticker|document|gif|contact card|gambar|foto|dokumen|stiker|media tidak disertakan)(?: omitted| tidak disertakan)?>?|<attached: .*>|<terlampir: .*>|.+ (?:omitted|tidak disertakan))$/i, FILE = /^(.*\.(?:jpe?g|png|webp|mp4|opus|pdf|docx?|xlsx?|vcf)) \((?:file attached|file terlampir)\)/i;

/** a, b, c are the three parts of a date as written; which is the day follows from the whole chat. */
type Raw = { a: number; b: number; c: number; h: number; m: number; rest: string };
function head(line: string): Raw | null {
  let x = line.match(BRACKET) ?? line.match(DASH), web = false; if (!x) { x = line.match(WEB); web = !!x; } if (!x) return null;
  const [a, b, c, h, m, ap] = web ? [x[4], x[5], x[6], x[1], x[2], x[3]] : [x[1], x[2], x[3], x[4], x[5], x[6]]; let hour = +h; if (ap) hour = (hour % 12) + (ap.toLowerCase() === "p" ? 12 : 0); if (hour > 23 || +m > 59) return null;
  return { a: +a, b: +b, c: +c, h: hour, m: +m, rest: x[7] };
}
const make = (r: Raw, order: "dmy" | "mdy"): number => { const y0 = r.a > 31 ? r.a : r.c, y = y0 < 100 ? 2000 + y0 : y0, mo = r.a > 31 ? r.b : order === "dmy" ? r.b : r.a, d = r.a > 31 ? r.c : order === "dmy" ? r.a : r.b; return mo < 1 || mo > 12 || d < 1 || d > 31 ? NaN : new Date(y, mo - 1, d, r.h, r.m).getTime(); };

export function readChat(text: string, file = "", now = Date.now()): ChatFile {
  const raw: (Raw & { name: string; text: string })[] = []; let skipped = 0, open = false;
  for (const l0 of text.replace(SOFT, "").replace(SPACE, " ").split(/\r?\n/)) {
    const h = head(l0); if (!h) { if (open && raw.length) raw[raw.length - 1].text += `\n${l0}`; continue; }
    const m = h.rest.match(/^([^:]{1,80}): ?([\s\S]*)$/); open = !!m; if (!m) { skipped++; continue; }                 // "Messages are end-to-end encrypted", "You added ..."
    raw.push({ ...h, name: m[1].trim(), text: m[2] });
  }
  // day first or month first: a part above 12 settles it; else the order in which the chat runs forward and not into the future; else the one that ends closer to today
  const bad = (o: "dmy" | "mdy") => { let n = 0, was = 0; for (const r of raw) { const t = make(r, o); if (Number.isNaN(t)) n += 100; else { if (t < was - 60000) n++; if (t > now + 86400000) n += 5; was = t; } } return n; };
  const x = bad("mdy") - bad("dmy"), end = (o: "dmy" | "mdy") => (raw.length ? now - make(raw[raw.length - 1], o) : 0), order = x < 0 || (x === 0 && end("mdy") < end("dmy")) ? "mdy" : "dmy", lines: ChatLine[] = [];
  for (const r of raw) {
    const t = make(r, order); let x = r.text.trim().replace(/\s*<(?:this message was edited|pesan ini diedit)>\s*$/i, ""); if (Number.isNaN(t) || !x || /^(?:this message was deleted|you deleted this message|pesan ini (?:telah )?dihapus|null)\.?$/i.test(x)) { skipped++; continue; }
    const f = x.match(FILE); if (f) x = `[${f[1]} attached: open it in WhatsApp]`; else if (MEDIA.test(x)) x = "[picture, voice note or file: open it in WhatsApp]"; lines.push({ t: new Date(t).toISOString(), name: r.name, text: x.slice(0, 4000) });
  }
  const count = new Map<string, number>(); for (const l of lines) count.set(l.name, (count.get(l.name) ?? 0) + 1); const names = [...count].map(([name, n]) => ({ name, n })).sort((x, y) => y.n - x.n);
  const other = file.replace(/\.(?:zip|txt)$/i, "").match(/(?:whatsapp chat|chat whatsapp)\s*(?:with|dengan|-)?\s*(.+)$/i)?.[1]?.trim(), us = names.find((x) => /kraka/i.test(x.name))?.name ?? (names.length === 2 && other ? names.find((x) => x.name !== other)?.name : undefined);
  const theirs = names.filter((x) => x.name !== us).map((x) => x.name).concat(other ?? []).find((x) => /^\+[\d\s().-]{8,}$/.test(x)); return { lines, names, us, phone: theirs?.trim(), skipped };
}

/** The text inside the .zip an iPhone makes. Only the chat itself is unpacked, never the pictures. */
export async function chatInZip(buf: ArrayBuffer): Promise<string | null> {
  const v = new DataView(buf), u = new Uint8Array(buf); let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) return null;
  let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true);
  for (let i = 0; i < n && p + 46 <= buf.byteLength && v.getUint32(p, true) === 0x02014b50; i++) {
    const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), full = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), name = new TextDecoder().decode(u.subarray(p + 46, p + 46 + nl)), at = v.getUint32(p + 42, true); p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (!/(^|\/)[^/]*\.txt$/i.test(name) || full > 30_000_000) continue; const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), part = u.slice(start, start + size);
    return how === 0 ? new TextDecoder().decode(part) : new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  }
  return null;
}
