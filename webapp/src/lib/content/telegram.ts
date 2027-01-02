/** Telegram bot for the content studio (a separate Leads bot handles buyers and freight: lib/leads/bot.ts). The app asks Telegram for new messages (long polling), so it needs no public address.
 *  Only the paired chat is answered. Pairing: Settings shows a one-time code; the owner sends "/pair <code>" to the bot.
 *  The token comes from TELEGRAM_CONTENT_BOT_TOKEN (or the older TELEGRAM_BOT_TOKEN); it is never stored or logged. An OK in Telegram is an owner decision through the same governance as Today. */
import fs from "node:fs";
import type { Store } from "../types";
import { load, transact, audit } from "../store";
import { platformById } from "../agents/content";
import { LINES, lineById, isLine } from "./lines";
import { SHOT_TYPES, isShot, type ContentDay } from "./types";
import { contentSettings, angleById } from "./plan";
import { ensureBrief, runEdit, decideDay, requestChanges, localDate, dayFor, dayNow, daysOn, onContent, jobRunning, autoText, planWords } from "./day";
import { prepare, commit } from "./library";
import { saveLogo, useLogo } from "./brand";
import { mediaPath } from "./media";
import { versionScore, boardLine } from "./review";
import { tasteText } from "./learn";
import { makeApi, runPolling, type Api } from "../telegram-core";
import { setFootage, clearFootage, pickSummary, type PickResult } from "./footage";
import { candidates, readFilter, describe, numbers, parsePicks, localDay, byNumber, ownerOrder } from "./pick";
import { capcutPack, acceptPolished, platformIn, videoRender } from "./capcut";

type Btn = { text: string; callback_data: string };
export type { Api };
interface Upload { fileId: string; name: string; size?: number; line?: string; shot?: string }
type ListQuery = { filter: ReturnType<typeof readFilter>; page: number; music?: boolean };
const PAGE = 10;
const MAX_DOWNLOAD = 20 * 1024 * 1024, MAX_SEND = 49 * 1024 * 1024;
const kb = (rows: Btn[][]) => ({ inline_keyboard: rows });
const chunk = <T,>(a: T[], n: number) => a.reduce<T[][]>((r, x, i) => (i % n ? r[r.length - 1].push(x) : r.push([x]), r), []);

/** Telegram takes 4,096 characters a message. A longer caption comes in several, cut at an empty line. */
export function parts(text: string, max = 3900): string[] {
  const out = [""]; for (const block of text.split("\n\n").flatMap((b) => b.match(new RegExp(`[\\s\\S]{1,${max}}`, "g")) ?? [])) { const now = out[out.length - 1], next = now ? `${now}\n\n${block}` : block; if (next.length <= max) out[out.length - 1] = next; else out.push(block); }
  return out.filter(Boolean);
}
const nth = (d: ContentDay) => (d.slot ? `, post ${d.slot}` : "");
export function briefText(d: ContentDay): string {
  return [`Content idea for ${d.date}${nth(d)}: ${d.title}`, "", ...d.why.map((w) => `- ${w}`), "", `Footage: ${d.needs.map((n) => `${n.shot} ${n.have}/${n.min}`).join(", ")}${d.needs.some((n) => n.have < n.min) ? " (send me clips or photos to fill the gaps)" : ""}`,
    `Platforms: ${d.platforms.map((p) => `${platformById(p.platform).name} ${p.time}`).join(", ")}`, `Captions: ${d.langs.join(", ")}`].join("\n");
}
export function readyText(d: ContentDay): string {
  const v = d.versions.find((x) => x.id === d.chosen); const notes = (v?.reviews ?? []).flatMap((r) => r.checks.filter((c) => !c.ok).map((c) => `${r.role}${c.level === "fail" ? " (must fix)" : ""}: ${c.note}`));
  return [`Final edit ready${nth(d)}: ${d.title}`, v ? `Score ${v.score}, ${versionScore(v.reviews).pass ? "all required checks pass" : "some required checks fail"}.` : "", v ? `Board: ${boardLine(v.reviews)}` : "", ...d.log.filter((l) => l.who === "Supervisor").slice(-3).map((l) => l.text),
    notes.length ? "\nTeam notes:" : "", ...notes.slice(0, 8).map((n) => `- ${n}`), notes.length > 8 ? `- and ${notes.length - 8} more on the Content page` : "", "", footageLine(d), "", autoText(load(), d),
    "Want to finish it in CapCut? Press CapCut pack, polish it, then send the MP4 back as a File with the caption \"final\"."].filter((x) => x !== "").join("\n");
}

/** The footage numbers in the final cut, so a change request can name them ("tanpa klip 4"). */
export function footageLine(d: ContentDay): string {
  const s = load(), lib = s.contentAssets ?? [], nums = numbers(lib), v = d.versions.find((x) => x.id === d.chosen), vid = v?.renders.find((r) => r.kind === "video") ?? v?.renders[0];
  const ids = [...new Set((vid?.plan.slots ?? []).map((x) => x.assetId).filter((x): x is string => !!x))];
  return ids.length ? `Footage in this cut: ${ids.map((id) => `#${nums.get(id)}${id === d.footage?.first ? " (opening)" : ""}`).join(", ")}${d.footage ? ` (${d.footage.mode === "only" ? "only your picks" : "your picks first"})` : ""}. Say e.g. "tanpa klip ${nums.get(ids[0])}" or "pakai klip N untuk pembuka".` : "";
}

export function createBot(api: Api) {
  const chats = new Map<number, { upload?: Upload; change?: string; denied?: boolean; list?: ListQuery }>(); let wrongPairs = 0;
  const send = (chat: number, text: string, markup?: unknown) => api.call("sendMessage", { chat_id: chat, text: text.slice(0, 4000), ...(markup ? { reply_markup: markup } : {}), disable_web_page_preview: true });
  const owner = () => contentSettings(load()).telegram?.chatId;
  const sendFile = async (chat: number, method: "sendVideo" | "sendPhoto" | "sendDocument", rel: string, caption: string, fileName?: string) => {
    const abs = mediaPath(rel); if (!fs.existsSync(abs)) return; if (fs.statSync(abs).size > MAX_SEND) return send(chat, `${caption}\n(The file is larger than Telegram allows for bots; download it on the Content page.)`);
    const f = new FormData(), field = method === "sendVideo" ? "video" : method === "sendPhoto" ? "photo" : "document";
    f.append("chat_id", String(chat)); f.append("caption", caption.slice(0, 1000)); f.append(field, new Blob([new Uint8Array(fs.readFileSync(abs))]), fileName ?? abs.split("/").pop());
    if (method === "sendVideo") f.append("supports_streaming", "true");
    return api.call(method, f);
  };
  const today = (slot?: number) => (slot ? dayFor(load(), localDate(), slot) : dayNow(load(), localDate()));
  // the second post of a day carries its number on every button, so an old button never acts on the other one
  const dayButtons = (d: ContentDay): Btn[][] => buttons(d).map((r) => r.map((b) => ({ ...b, callback_data: `${b.callback_data}@${d.slot ?? 1}` })));
  const buttons = (d: ContentDay): Btn[][] => d.status === "approved" ? [[{ text: "Stop this post", callback_data: "skip" }, { text: "Change something", callback_data: "chg" }]] : d.status === "brief" ? [[{ text: "Start editing now", callback_data: "edit" }, { text: "Choose footage", callback_data: "foot" }], [{ text: "Another idea", callback_data: "new" }, { text: "Skip today", callback_data: "skip" }]]
    : d.status === "awaiting-owner" ? [[{ text: "OK to post", callback_data: "ok" }, { text: "Change something", callback_data: "chg" }], [{ text: "CapCut pack", callback_data: "capcut" }, { text: "Other footage", callback_data: "foot" }], [{ text: "Skip today", callback_data: "skip" }]] : [];

  // ------------------------------------------------------------ choosing footage
  // files sent to this bot today (uploads on the Content page are chosen there with the tick boxes)
  const todayNew = () => { const t = localDate(); return (load().contentAssets ?? []).filter((a) => a.source === "telegram" && !a.archived && a.rights && a.quality.level !== "bad" && localDay(a.uploadedAt) === t); };
  async function showList(chat: number, q: ListQuery) {
    const s = load(), lib = s.contentAssets ?? [], nums = numbers(lib), d = dayNow(s, localDate());
    const filter = q.filter && Object.keys(q.filter).length ? q.filter : { line: d?.line };
    const all = candidates(lib, { ...filter, music: q.music }).filter((a) => !q.music || a.kind === "music"), page = all.slice(q.page * PAGE, q.page * PAGE + PAGE);
    chats.set(chat, { ...chats.get(chat), list: q });
    if (!page.length) return send(chat, q.page ? "No more footage in this list." : `No usable footage${filter.line && filter.line !== "any" ? ` for ${lineById(filter.line)?.name}` : ""}${filter.shot ? ` of that shot type` : ""}. Try /footage all, or send clips and photos to the bot.`);
    const pics = page.filter((a) => a.thumb);
    if (pics.length) {
      try {
        const f = new FormData(); f.append("chat_id", String(chat));
        if (pics.length === 1) { f.append("caption", `#${nums.get(pics[0].id)}`); f.append("photo", new Blob([new Uint8Array(fs.readFileSync(mediaPath(pics[0].thumb!)))]), "t.jpg"); await api.call("sendPhoto", f); }
        else { f.append("media", JSON.stringify(pics.map((a, i) => ({ type: "photo", media: `attach://t${i}`, caption: `#${nums.get(a.id)}` })))); pics.forEach((a, i) => f.append(`t${i}`, new Blob([new Uint8Array(fs.readFileSync(mediaPath(a.thumb!)))]), `t${i}.jpg`)); await api.call("sendMediaGroup", f); }
      } catch { /* the list below is enough on its own */ }
    }
    const more = all.length > (q.page + 1) * PAGE;
    return send(chat, [d ? `Today's idea: ${d.title}.` : "", `${q.music ? "Music" : "Footage"} you can use (${q.page * PAGE + 1}-${q.page * PAGE + page.length} of ${all.length}):`, ...page.map((a) => describe(a, nums.get(a.id), localDate())), "",
      q.music ? "Reply with the track's number to add it to your picks." : "Reply with the numbers to use, in order, e.g. \"12 7 3\" or \"12 7 3 first 7\". Add \"+ library\" to let the library fill gaps.",
      `More: ${more ? "/footage next · " : ""}/footage all · /footage <line or shot> · /footage music · /footage clear`].filter(Boolean).join("\n"));
  }
  const pickButtons = (d: ContentDay, short: boolean): Btn[][] => d.status === "brief" || d.status === "failed" || d.status === "skipped"
    ? [[{ text: short ? "Edit anyway" : "Edit now", callback_data: "edit" }, { text: "Fill gaps from library", callback_data: "fill" }], [{ text: "Change picks", callback_data: "foot" }]]
    : [[{ text: "Change picks", callback_data: "foot" }]];
  async function picked(chat: number, run: (s: Store) => PickResult) {
    let r: PickResult; try { r = transact(run); } catch (e) { return send(chat, (e as Error).message); }
    const s = load(), d = r.day, text = pickSummary(s, d, r.refused);
    return send(chat, [r.switched ?? "", r.reopened ? "The version that was waiting is withdrawn; the next edit uses these files." : "", text].filter(Boolean).join("\n"), kb(pickButtons(d, /too little/.test(text))));
  }
  const ids = (nums: number[]) => { const lib = load().contentAssets ?? []; return nums.map((n) => byNumber(lib, n)?.id ?? `#${n}`); };
  async function pickNumbers(chat: number, text: string): Promise<unknown> {
    const p = parsePicks(text); if (!p) return undefined;
    const st = chats.get(chat) ?? {}, d = today(), lib = load().contentAssets ?? [];
    const unknown = p.nums.filter((n) => !byNumber(lib, n)); if (unknown.length === p.nums.length) return send(chat, `There is no ${unknown.map((n) => `#${n}`).join(", ")} in the library. Send /footage for the list.`);
    // a music number on its own, after "/footage music", is added to the current picks
    if (st.list?.music && d?.footage && p.nums.every((n) => byNumber(lib, n)?.kind === "music")) {
      const fp = d.footage; return picked(chat, (st2) => setFootage(st2, localDate(), { ids: [...fp.ids.filter((x) => lib.find((a) => a.id === x)?.kind !== "music"), ...ids(p.nums)], first: fp.first, mode: fp.mode, by: "owner (Telegram)", slot: d.slot }));
    }
    const first = p.first ? byNumber(lib, p.first)?.id : undefined;
    return picked(chat, (st2) => setFootage(st2, localDate(), { ids: ids(p.nums), first, mode: p.plus ? "plus" : "only", by: "owner (Telegram)", slot: d?.slot }));
  }
  const status = (d?: ContentDay) => !d ? "No content planned yet today. Send /brief for an idea." : `${d.date}${nth(d)}: ${d.title}\nStatus: ${d.status}${d.status === "editing" ? " (this takes a few minutes)" : ""}${d.status === "approved" ? `\nPackages: ${d.platforms.map((p) => `${platformById(p.platform).name} ${d.packaged[p.platform] ? "sent" : p.time}`).join(", ")}` : ""}`;

  async function act(chat: number, order: string) {
    const [what, at] = order.split("@"), slot = +at || undefined, d = today(slot);
    if (what === "today" && !slot && daysOn(load(), localDate()).length > 1) { for (const x of daysOn(load(), localDate())) await send(chat, status(x), kb(dayButtons(x))); return undefined; }
    if (what === "new" || what === "brief") { try { const n = transact((s) => ensureBrief(s, localDate(), { force: true, slot: d?.slot })); return send(chat, briefText(n), kb(dayButtons(n))); } catch (e) { return send(chat, (e as Error).message); } }
    if (what === "edit") {
      const n = d ?? transact((s) => ensureBrief(s, localDate())); if (jobRunning()) return send(chat, "An edit is already running.");
      if (!["brief", "changes", "failed"].includes(n.status)) return send(chat, status(n), kb(dayButtons(n)));
      void runEdit(n.id); return send(chat, `Editing started${n.footage ? ` with ${n.footage.mode === "only" ? "only the footage you chose" : "your footage first"}` : ""}. I will send the final preview when the team is done (a few minutes).`);
    }
    if (what === "foot") return showList(chat, { filter: {}, page: 0 });
    if (what === "use:lib") return send(chat, "Kept in the library. The editor uses it when it fits a day's idea; /footage lets you pick it any time.");
    if (what === "use:only" || what === "use:plus") {
      const fresh = todayNew(); if (!fresh.length) return send(chat, "No usable files were sent here today. Send clips or photos first, or pick from the library with /footage.");
      return picked(chat, (s) => setFootage(s, localDate(), { ids: fresh.map((a) => a.id).reverse(), mode: what === "use:only" ? "only" : "plus", by: "owner (Telegram)", slot: d?.slot }));
    }
    if (what === "fill") {
      const fp = d?.footage; if (!fp) return send(chat, "No footage is chosen today, so the editor already uses the library.");
      return picked(chat, (s) => setFootage(s, localDate(), { ids: fp.ids, first: fp.first, mode: "plus", by: "owner (Telegram)", slot: d?.slot }));
    }
    if (what === "capcut" || what.startsWith("capcut ")) {
      if (!d) return send(chat, status());
      const pl = platformIn(d, what.slice(6));
      if (!videoRender(d, pl)) return send(chat, pl ? `No finished ${platformById(pl).name} video today.` : "There is no finished video yet. Wait for the preview, then press CapCut pack.");
      try {
        await send(chat, "Making the CapCut pack (clean shots, music, captions .srt, end card, logo, README). This takes a minute.");
        const pack = await capcutPack(load(), d, pl);
        await sendFile(chat, "sendDocument", pack.file, `CapCut pack, ${platformById(pack.platform).name}. Unzip, follow README.txt (or give computer_use_prompt.txt to a computer-use assistant on your Mac), then send the export back as a File with the caption "final${pl ? ` ${pack.platform}` : ""}".`, pack.name);
        return undefined;
      } catch (e) { return send(chat, (e as Error).message); }
    }
    if (!d) return send(chat, status());
    if (what === "ok") { try { transact((s) => decideDay(s, d.id, "approved", "owner (Telegram)")); return send(chat, `Approved${nth(d)}. ${autoText(load(), d)} ${planWords(load(), [d.id])} Planned times: ${d.platforms.map((p) => `${platformById(p.platform).name} ${p.time}`).join(", ")}.`); } catch (e) { return send(chat, (e as Error).message); } }
    if (what === "skip") { try { transact((s) => decideDay(s, d.id, "skip", "owner (Telegram)")); return send(chat, `Stopped${nth(d)}. Nothing more of it goes out.`); } catch (e) { return send(chat, (e as Error).message); } }
    if (what === "chg") { chats.set(chat, { ...chats.get(chat), change: d.id }); return send(chat, "What should change? For example: shorter, brighter, no music, bigger text, different opening shot."); }
    return send(chat, status(d), kb(dayButtons(d)));
  }

  async function handle(u: any) {
    const msg = u.message, cb = u.callback_query, chat: number | undefined = msg?.chat?.id ?? cb?.message?.chat?.id; if (!chat) return;
    const text: string = (msg?.text ?? "").trim();
    if (/^\/pair\b/.test(text)) {
      const code = text.split(/\s+/)[1] ?? "", want = contentSettings(load()).telegram?.pairCode;
      if (want && code === want && wrongPairs < 5) { transact((s) => { const c = contentSettings(s); c.telegram = { chatId: chat, pairedAt: new Date().toISOString() }; s.settings.content = c; audit(s, "owner", "telegram.paired", `chat ${chat}`); }); wrongPairs = 0; return send(chat, "Paired. You will get the daily content idea, the final preview and the files here. Send /help for commands."); }
      wrongPairs++; transact((s) => { audit(s, "content bot", "bot.pair_failed", `wrong code from chat ${chat}`); if (wrongPairs >= 5) { const c = contentSettings(s); c.telegram = { ...c.telegram, pairCode: undefined }; s.settings.content = c; } });
      return send(chat, "That code is wrong or expired. Make a new one on the Content page, Schedule tab.");
    }
    if (chat !== owner()) { const st = chats.get(chat) ?? {}; if (!st.denied) { chats.set(chat, { ...st, denied: true }); await send(chat, "This is a private bot."); } return; }
    const st = chats.get(chat) ?? {};
    if (cb) {
      await api.call("answerCallbackQuery", { callback_query_id: cb.id }).catch(() => undefined);
      const data: string = cb.data ?? "";
      if (data.startsWith("line:") && st.upload) { st.upload.line = data.slice(5); chats.set(chat, st); return send(chat, "Which kind of shot is it?", kb(chunk(SHOT_TYPES.map((x) => ({ text: x.name, callback_data: `shot:${x.id}` })), 2))); }
      if (data.startsWith("shot:") && st.upload) { st.upload.shot = data.slice(5); chats.set(chat, st); return send(chat, "Do you own this file or have the right to use it in ads?", kb([[{ text: "Yes, I may use it", callback_data: "rights:yes" }, { text: "No", callback_data: "rights:no" }]])); }
      if (data.startsWith("rights:") && st.upload) {
        const up = st.upload; chats.set(chat, { ...st, upload: undefined });
        if (data !== "rights:yes") return send(chat, "Not added. Only footage you own or may use goes into the library.");
        if (!isLine(up.line) && up.line !== "all" || !isShot(up.shot)) return send(chat, "Something was missing; send the file again.");
        const f = await api.call("getFile", { file_id: up.fileId }); const data2 = await api.download(f.file_path);
        const prep = await prepare(load().contentAssets ?? [], { name: up.name, data: data2, line: up.line as never, shot: up.shot as never, rights: true, source: "telegram" });
        const r = prep.ok ? transact((st2) => commit(st2, prep.asset)) : prep;
        if (!r.ok) return send(chat, r.error);
        const no = numbers(load().contentAssets ?? []).get(r.asset.id), fresh = todayNew().length;
        const usableNow = r.asset.quality.level !== "bad";
        return send(chat, `Added to the library as #${no} (${r.asset.id}): ${r.asset.kind === "music" ? "music" : `${lineById(r.asset.line)?.name ?? "all lines"}, ${SHOT_TYPES.find((x) => x.id === r.asset.shot)?.name}`}. Quality: ${r.asset.quality.level}${r.asset.quality.flags.length ? ` (${r.asset.quality.flags.join("; ")})` : ""}.`
          + (fresh ? `\n${fresh} usable file(s) sent here today. Use them for today's edit?${usableNow ? "" : " (This one cannot be used.)"} Send more first if you have them.` : ""),
          fresh ? kb([[{ text: "Only these", callback_data: "use:only" }, { text: "These + library", callback_data: "use:plus" }], [{ text: "Just add to library", callback_data: "use:lib" }]]) : undefined);
      }
      return act(chat, data);
    }
    const file = msg?.document ?? msg?.video ?? msg?.audio ?? (msg?.photo ? msg.photo[msg.photo.length - 1] : null);
    if (file && /^\/?(final|polished|hasil)\b/i.test(msg?.caption ?? "")) {        // the owner's CapCut export replaces the agents' cut before the OK
      const d = today(); if (!d) return send(chat, status());
      if ((file.file_size ?? 0) > MAX_DOWNLOAD) return send(chat, "Telegram lets bots download files up to 20 MB. Upload the polished MP4 on the Content page instead (Today's content, \"Replace with polished file\"), or export at a lower bitrate.");
      if (msg.photo) return send(chat, "That is a photo. Send the exported MP4 as a File with the caption \"final\".");
      const pl = platformIn(d, (msg.caption ?? "").replace(/^\/?(final|polished|hasil)\b/i, ""));
      await send(chat, "Checking the polished file (length, size, shape, loudness, black frames)…");
      const f = await api.call("getFile", { file_id: file.file_id }); const data = await api.download(f.file_path);
      const res = await acceptPolished(d.id, pl, data, file.file_name ?? "polished.mp4", "owner (Telegram)");
      if (!res.ok) return send(chat, [`Not used${res.platform ? ` for ${platformById(res.platform).name}` : ""}:`, ...res.fails.map((x) => `- ${x}`), "Fix it in CapCut and send it again. The agents' cut is still the one waiting for your OK."].join("\n"));
      const n = today()!;
      return send(chat, [`Polished file accepted for ${platformById(res.platform!).name}: ${res.measured?.duration?.toFixed(1)} s, ${res.measured?.w}x${res.measured?.h}${res.measured?.loudness !== undefined ? `, ${res.measured.loudness} LUFS` : ""}.`,
        ...res.notes.map((x) => `Note: ${x}`), "Text, stickers and effects you added in CapCut were not reviewed by the agents. The post captions still come from them.",
        "This file is what gets posted after your OK. Other platforms keep the agents' cut (send \"final <platform>\" to replace one)."].join("\n"), kb(dayButtons(n)));
    }
    if (file && /^\/?logo\b/i.test(msg?.caption ?? "")) {                 // a picture captioned "logo" replaces the corner watermark
      if ((file.file_size ?? 0) > MAX_DOWNLOAD) return send(chat, "That file is over 20 MB; a logo should be far smaller.");
      const f = await api.call("getFile", { file_id: file.file_id }); const r = await saveLogo(await api.download(f.file_path));
      if (!r.ok) return send(chat, r.error);
      transact((s) => useLogo(s, r.file)); return send(chat, `Logo saved. It goes in the corner of every picture and clip from the next edit on.${r.note ? ` ${r.note}` : ""}`);
    }
    if (file) {
      if ((file.file_size ?? 0) > MAX_DOWNLOAD) return send(chat, "Telegram lets bots download files up to 20 MB. Send a shorter clip, or upload it on the Content page, Library tab.");
      const name = file.file_name ?? (msg.photo ? `telegram-photo-${file.file_unique_id}.jpg` : msg.video ? `telegram-video-${file.file_unique_id}.mp4` : `telegram-audio-${file.file_unique_id}.mp3`);
      chats.set(chat, { ...st, upload: { fileId: file.file_id, name, size: file.file_size } });
      return send(chat, `${msg.photo ? "Tip: send photos as a File to keep full quality. " : ""}Which product line is it for?`, kb([...chunk(LINES.map((l) => ({ text: l.name, callback_data: `line:${l.id}` })), 2), [{ text: "All lines (music, brand)", callback_data: "line:all" }]]));
    }
    if (st.change && text && !text.startsWith("/")) {
      const dayId = st.change; chats.set(chat, { ...st, change: undefined });
      try { const f = transact((s) => requestChanges(s, dayId, text, "owner (Telegram)")); void runEdit(dayId); return send(chat, f.understood.length ? `Re-editing with: ${f.understood.join(", ")}. I will send the new preview.` : "I could not turn that into an edit setting, so the editor tries a different opening and cut. For specific shots, send me the footage."); }
      catch (e) { return send(chat, (e as Error).message); }
    }
    if (text && !text.startsWith("/")) { const r = await pickNumbers(chat, text); if (r !== undefined) return r; }
    const cmd = text.split(/\s+/)[0].toLowerCase().replace(/@\w+$/, ""), arg = text.slice(text.split(/\s+/)[0].length).trim();
    if (cmd === "/use" || cmd === "/pakai") { const r = await pickNumbers(chat, arg); return r !== undefined ? r : send(chat, "Send the numbers from /footage, e.g. /use 12 7 3 first 7"); }
    if (cmd === "/footage" || cmd === "/footages" || cmd === "/aset") {
      const a = arg.toLowerCase(), last = st.list;
      if (/^(clear|reset|hapus)$/.test(a)) { try { transact((s) => clearFootage(s, localDate(), "owner (Telegram)", today()?.slot)); return send(chat, "Cleared. The editor chooses the footage from the library again."); } catch (e) { return send(chat, (e as Error).message); } }
      if (/^(next|more|lagi|berikutnya)$/.test(a)) return showList(chat, last ? { ...last, page: last.page + 1 } : { filter: {}, page: 0 });
      if (/^(music|musik|lagu)$/.test(a)) return showList(chat, { filter: { line: "any" }, page: 0, music: true });
      if (/^(now|current|picked|pilihan)$/.test(a)) { const d = today(); return send(chat, d ? pickSummary(load(), d) : status()); }
      const f = readFilter(arg); if (!f) return send(chat, "I do not know that filter. Use a product line (coconut, sawdust, halaban, tamarind, mixed), a shot type (product, ember, packing, loading, lab, process, team) or all.");
      return showList(chat, { filter: f, page: 0 });
    }
    if (cmd === "/capcut") return act(chat, `capcut ${arg}`);
    if (cmd === "/change" && arg) { const d = today(); if (!d) return send(chat, status()); chats.set(chat, { ...st, change: d.id }); return handle({ message: { ...msg, text: arg } }); }
    if (cmd === "/start" || cmd === "/help") return send(chat, ["Commands:", "/today: what is planned and its status", "/brief: a new content idea for today", "/edit: start editing now", "/ok: approve the final edit", "/change <what>: ask for changes", "/skip: skip today", "/library: what footage you have", "/style: the edit preferences learned from your changes (/style reset to clear)",
      "/footage: choose the footage for today (numbers, e.g. \"12 7 3 first 7\"); /footage all, /footage coconut, /footage packing, /footage music, /footage next, /footage clear",
      "/capcut: a pack to finish today's video in CapCut (/capcut tiktok for another platform). Send the export back as a File with the caption \"final\".", "", "Send a photo, video (up to 20 MB) or music file to add it to the library. Send photos as a File for full quality.", "Send a PNG with the caption \"logo\" to change the corner logo."].join("\n"));
    if (cmd === "/style") {
      if (/^(reset|clear|hapus)$/i.test(arg)) { transact((s) => { const c = contentSettings(s); delete c.style; s.settings.content = c; audit(s, "owner", "content.style.reset", "learned edit preferences cleared"); }); return send(chat, "Cleared. New days start from the standard edit again."); }
      const st0 = contentSettings(load()).style, t = tasteText(st0);
      return send(chat, t.length ? ["Every new day starts with what you asked for before:", ...t.map((x) => `- ${x}`), "", ...(st0?.notes.slice(0, 3).map((n) => `From "${n.text}"`) ?? []), "", "/style reset clears it."].join("\n") : "Nothing learned yet. When you ask for a change (for example \"text too fast\"), it stays for the next days.");
    }
    if (cmd === "/library") { const lib = (load().contentAssets ?? []).filter((a) => !a.archived); return send(chat, LINES.map((l) => `${l.name}: ${lib.filter((a) => a.line === l.id && a.kind === "video").length} clip(s), ${lib.filter((a) => a.line === l.id && a.kind === "image").length} photo(s)`).concat(`Music: ${lib.filter((a) => a.kind === "music").length} track(s)`).join("\n")); }
    const map: Record<string, string> = { "/today": "today", "/brief": "brief", "/edit": "edit", "/ok": "ok", "/skip": "skip", "/change": "chg" };
    return act(chat, map[cmd] ?? "today");
  }

  async function notify(n: Parameters<Parameters<typeof onContent>[0]>[0]) {
    const chat = owner(); if (!chat) return;
    if (n.kind === "brief") return send(chat, briefText(n.day), kb(dayButtons(n.day)));
    if (n.kind === "failed") return send(chat, `Editing failed for ${n.day.date}${nth(n.day)}: ${n.day.log.at(-1)?.text ?? ""}\nOpen the Content page, or send /edit to try again.`);
    if (n.kind === "ready" || n.kind === "auto") {
      const v = n.day.versions.find((x) => x.id === n.day.chosen); const vid = v?.renders.find((r) => r.kind === "video" && r.file), img = v?.renders.find((r) => r.kind === "image" && r.file);
      if (vid) await sendFile(chat, "sendVideo", vid.file, `${platformById(vid.platform).name}: final edit`).catch(() => undefined);
      if (img) await sendFile(chat, "sendPhoto", img.file, `${platformById(img.platform).name}: final picture`).catch(() => undefined);
      if (n.kind === "auto") return send(chat, [n.day.auto ? "" : "Made again with another opening picture. Your OK from before counts.", `${n.day.auto ? "Autopilot" : "Goes out"}${nth(n.day)}: ${n.day.title}. ${autoText(load(), n.day)}`, `Times: ${n.day.platforms.filter((p) => !n.day.held?.[p.platform]).map((p) => `${platformById(p.platform).name} ${p.time}`).join(", ")}.`, ...Object.entries(n.day.held ?? {}).map(([p, why]) => `Held back, ${platformById(p as never).name}: ${why}`), "You need to do nothing. To stop or change it, press a button."].filter(Boolean).join("\n"), kb(dayButtons(n.day)));
      return send(chat, readyText(n.day), kb(dayButtons(n.day)));
    }
    if (n.kind === "published" && n.platform) return send(chat, `${platformById(n.platform).name}: posted.${n.url ? `\n${n.url}` : ""}`);
    if (n.kind === "publish_failed" && n.platform) return send(chat, `${platformById(n.platform).name}: I could not post it: ${n.error}\nThe ready-to-post file follows, so you can post it yourself.`);
    if (n.kind === "package" && n.platform) {
      const pl = platformById(n.platform), media = (n.files ?? []).find((f) => !f.endsWith(".txt"));
      if (media) await sendFile(chat, "sendDocument", media, `${pl.name}: post now (${n.day.platforms.find((p) => p.platform === n.platform)?.time})`).catch(() => send(chat, `${pl.name}: the file is on the Content page.`));
      for (const c of n.captions ?? []) for (const part of parts(`${pl.name} caption, ${c.name}:\n\n${c.text}`)) await send(chat, part);
      if (!n.captions?.length) await send(chat, `${pl.name}: no caption field; the text is on the picture.`);
    }
  }
  return { handle, notify };
}

/** Starts long polling once per server process (only when TELEGRAM_BOT_TOKEN is set). */
export function startTelegram() {
  const api = makeApi(process.env.TELEGRAM_BOT_TOKEN!);
  const bot = createBot(api);
  const started = runPolling("content", api, bot.handle, () => contentSettings(load()).telegram?.offset,
    (offset) => transact((s) => { const c = contentSettings(s); if (c.telegram) { c.telegram.offset = offset; s.settings.content = c; } }));
  if (started) onContent((n) => { void bot.notify(n).catch(() => undefined); });
  return started;
}
void angleById;
