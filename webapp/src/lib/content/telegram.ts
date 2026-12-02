/** Telegram bot for the content studio (a separate Leads bot handles buyers and freight: lib/leads/bot.ts). The app asks Telegram for new messages (long polling), so it needs no public address.
 *  Only the paired chat is answered. Pairing: Settings shows a one-time code; the owner sends "/pair <code>" to the bot.
 *  The token comes from TELEGRAM_CONTENT_BOT_TOKEN (or the older TELEGRAM_BOT_TOKEN); it is never stored or logged. An OK in Telegram is an owner decision through the same governance as Today. */
import fs from "node:fs";
import { load, transact, audit } from "../store";
import { platformById } from "../agents/content";
import { LINES, lineById, isLine } from "./lines";
import { SHOT_TYPES, isShot, type ContentDay } from "./types";
import { contentSettings, angleById } from "./plan";
import { ensureBrief, runEdit, decideDay, requestChanges, localDate, dayFor, onContent, jobRunning, autoText } from "./day";
import { prepare, commit } from "./library";
import { saveLogo, useLogo } from "./brand";
import { mediaPath } from "./media";
import { versionScore, boardLine } from "./review";
import { tasteText } from "./learn";
import { makeApi, runPolling, type Api } from "../telegram-core";

type Btn = { text: string; callback_data: string };
export type { Api };
interface Upload { fileId: string; name: string; size?: number; line?: string; shot?: string }
const MAX_DOWNLOAD = 20 * 1024 * 1024, MAX_SEND = 49 * 1024 * 1024;
const kb = (rows: Btn[][]) => ({ inline_keyboard: rows });
const chunk = <T,>(a: T[], n: number) => a.reduce<T[][]>((r, x, i) => (i % n ? r[r.length - 1].push(x) : r.push([x]), r), []);

export function briefText(d: ContentDay): string {
  return [`Content idea for ${d.date}: ${d.title}`, "", ...d.why.map((w) => `- ${w}`), "", `Footage: ${d.needs.map((n) => `${n.shot} ${n.have}/${n.min}`).join(", ")}${d.needs.some((n) => n.have < n.min) ? " (send me clips or photos to fill the gaps)" : ""}`,
    `Platforms: ${d.platforms.map((p) => `${platformById(p.platform).name} ${p.time}`).join(", ")}`, `Captions: ${d.langs.join(", ")}`].join("\n");
}
export function readyText(d: ContentDay): string {
  const v = d.versions.find((x) => x.id === d.chosen); const notes = (v?.reviews ?? []).flatMap((r) => r.checks.filter((c) => !c.ok).map((c) => `${r.role}${c.level === "fail" ? " (must fix)" : ""}: ${c.note}`));
  return [`Final edit ready: ${d.title}`, v ? `Score ${v.score}, ${versionScore(v.reviews).pass ? "all required checks pass" : "some required checks fail"}.` : "", v ? `Board: ${boardLine(v.reviews)}` : "", ...d.log.filter((l) => l.who === "Supervisor").slice(-3).map((l) => l.text),
    notes.length ? "\nTeam notes:" : "", ...notes.slice(0, 8).map((n) => `- ${n}`), notes.length > 8 ? `- and ${notes.length - 8} more on the Content page` : "", "", autoText(load(), d)].filter((x) => x !== "").join("\n");
}

export function createBot(api: Api) {
  const chats = new Map<number, { upload?: Upload; change?: string; denied?: boolean }>(); let wrongPairs = 0;
  const send = (chat: number, text: string, markup?: unknown) => api.call("sendMessage", { chat_id: chat, text: text.slice(0, 4000), ...(markup ? { reply_markup: markup } : {}), disable_web_page_preview: true });
  const owner = () => contentSettings(load()).telegram?.chatId;
  const sendFile = async (chat: number, method: "sendVideo" | "sendPhoto" | "sendDocument", rel: string, caption: string) => {
    const abs = mediaPath(rel); if (!fs.existsSync(abs)) return; if (fs.statSync(abs).size > MAX_SEND) return send(chat, `${caption}\n(The file is larger than Telegram allows for bots; download it on the Content page.)`);
    const f = new FormData(), field = method === "sendVideo" ? "video" : method === "sendPhoto" ? "photo" : "document";
    f.append("chat_id", String(chat)); f.append("caption", caption.slice(0, 1000)); f.append(field, new Blob([new Uint8Array(fs.readFileSync(abs))]), abs.split("/").pop());
    if (method === "sendVideo") f.append("supports_streaming", "true");
    return api.call(method, f);
  };
  const today = () => dayFor(load(), localDate());
  const dayButtons = (d: ContentDay): Btn[][] => d.status === "brief" ? [[{ text: "Start editing now", callback_data: "edit" }, { text: "Another idea", callback_data: "new" }], [{ text: "Skip today", callback_data: "skip" }]]
    : d.status === "awaiting-owner" ? [[{ text: "OK to post", callback_data: "ok" }, { text: "Change something", callback_data: "chg" }], [{ text: "Skip today", callback_data: "skip" }]] : [];
  const status = (d?: ContentDay) => !d ? "No content planned yet today. Send /brief for an idea." : `${d.date}: ${d.title}\nStatus: ${d.status}${d.status === "editing" ? " (this takes a few minutes)" : ""}${d.status === "approved" ? `\nPackages: ${d.platforms.map((p) => `${platformById(p.platform).name} ${d.packaged[p.platform] ? "sent" : p.time}`).join(", ")}` : ""}`;

  async function act(chat: number, what: string) {
    const d = today();
    if (what === "new" || what === "brief") { try { const n = transact((s) => ensureBrief(s, localDate(), { force: true })); return send(chat, briefText(n), kb(dayButtons(n))); } catch (e) { return send(chat, (e as Error).message); } }
    if (what === "edit") { const n = d ?? transact((s) => ensureBrief(s, localDate())); if (jobRunning()) return send(chat, "An edit is already running."); void runEdit(n.id); return send(chat, "Editing started. I will send the final preview when the team is done (a few minutes)."); }
    if (!d) return send(chat, status());
    if (what === "ok") { try { transact((s) => decideDay(s, d.id, "approved", "owner (Telegram)")); return send(chat, `Approved. You will get each file with its captions at its posting time: ${d.platforms.map((p) => `${platformById(p.platform).name} ${p.time}`).join(", ")}.`); } catch (e) { return send(chat, (e as Error).message); } }
    if (what === "skip") { try { transact((s) => decideDay(s, d.id, "skip", "owner (Telegram)")); return send(chat, "Skipped. Nothing will be posted today."); } catch (e) { return send(chat, (e as Error).message); } }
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
        return send(chat, `Added to the library (${r.asset.id}): ${lineById(r.asset.line)?.name ?? "all lines"}, ${SHOT_TYPES.find((x) => x.id === r.asset.shot)?.name}. Quality: ${r.asset.quality.level}${r.asset.quality.flags.length ? ` (${r.asset.quality.flags.join("; ")})` : ""}.`);
      }
      return act(chat, data);
    }
    const file = msg?.document ?? msg?.video ?? msg?.audio ?? (msg?.photo ? msg.photo[msg.photo.length - 1] : null);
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
    const cmd = text.split(/\s+/)[0].toLowerCase().replace(/@\w+$/, ""), arg = text.slice(text.split(/\s+/)[0].length).trim();
    if (cmd === "/change" && arg) { const d = today(); if (!d) return send(chat, status()); chats.set(chat, { ...st, change: d.id }); return handle({ message: { ...msg, text: arg } }); }
    if (cmd === "/start" || cmd === "/help") return send(chat, ["Commands:", "/today: what is planned and its status", "/brief: a new content idea for today", "/edit: start editing now", "/ok: approve the final edit", "/change <what>: ask for changes", "/skip: skip today", "/library: what footage you have", "/style: the edit preferences learned from your changes (/style reset to clear)", "", "Send a photo, video (up to 20 MB) or music file to add it to the library. Send photos as a File for full quality.", "Send a PNG with the caption \"logo\" to change the corner logo."].join("\n"));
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
    if (n.kind === "failed") return send(chat, `Editing failed for ${n.day.date}: ${n.day.log.at(-1)?.text ?? ""}\nOpen the Content page, or send /edit to try again.`);
    if (n.kind === "ready") {
      const v = n.day.versions.find((x) => x.id === n.day.chosen); const vid = v?.renders.find((r) => r.kind === "video" && r.file), img = v?.renders.find((r) => r.kind === "image" && r.file);
      if (vid) await sendFile(chat, "sendVideo", vid.file, `${platformById(vid.platform).name}: final edit`).catch(() => undefined);
      if (img) await sendFile(chat, "sendPhoto", img.file, `${platformById(img.platform).name}: final picture`).catch(() => undefined);
      return send(chat, readyText(n.day), kb(dayButtons(n.day)));
    }
    if (n.kind === "published" && n.platform) return send(chat, `${platformById(n.platform).name}: posted.${n.url ? `\n${n.url}` : ""}`);
    if (n.kind === "publish_failed" && n.platform) return send(chat, `${platformById(n.platform).name}: I could not post it. Meta said: ${n.error}\nThe ready-to-post file follows, so you can post it yourself.`);
    if (n.kind === "package" && n.platform) {
      const pl = platformById(n.platform), media = (n.files ?? []).find((f) => !f.endsWith(".txt"));
      if (media) await sendFile(chat, "sendDocument", media, `${pl.name}: post now (${n.day.platforms.find((p) => p.platform === n.platform)?.time})`).catch(() => send(chat, `${pl.name}: the file is on the Content page.`));
      for (const c of n.captions ?? []) await send(chat, `${pl.name} caption, ${c.name}${c.lang !== "en" ? " (draft: have a native speaker check it)" : ""}:\n\n${c.text}`);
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
