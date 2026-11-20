/** Shared Telegram plumbing for the app's bots (content studio, leads). Each bot has its own token, its own pairing and its own polling loop.
 *  Long polling: the app asks Telegram for new messages, so it needs no public address. Tokens come from the environment only and are never logged. */
export interface BotSlot { chatId?: number; pairCode?: string; pairedAt?: string; offset?: number }
export interface Api { call: (method: string, params: Record<string, unknown> | FormData) => Promise<any>; download: (filePath: string) => Promise<Buffer> }

export function makeApi(token: string): Api {
  const base = (process.env.TELEGRAM_API_BASE || "https://api.telegram.org").replace(/\/$/, "");
  return {
    call: async (method, params) => {
      const body = params instanceof FormData ? params : JSON.stringify(params);
      const r = await fetch(`${base}/bot${token}/${method}`, { method: "POST", body, headers: params instanceof FormData ? undefined : { "content-type": "application/json" }, signal: AbortSignal.timeout(method === "getUpdates" ? 40000 : 120000) });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; result?: unknown; description?: string };
      if (!j.ok) throw new Error(`Telegram ${method}: ${j.description ?? r.status}`); return j.result;
    },
    download: async (filePath) => { const r = await fetch(`${base}/file/bot${token}/${filePath}`, { signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error(`Telegram download: ${r.status}`); return Buffer.from(await r.arrayBuffer()); },
  };
}

const g = globalThis as unknown as { __bots?: Record<string, { running: boolean; offset?: number }> };
/** Starts one polling loop per bot name per server process. Returns false when it is already running. */
export function runPolling(name: string, api: Api, handle: (u: any) => Promise<unknown>, loadOffset: () => number | undefined, saveOffset: (o: number) => void) {
  const all = (g.__bots ??= {}); if (all[name]?.running) return false;
  const me = (all[name] = { running: true as boolean, offset: undefined as number | undefined });
  let wait = 2000;
  const loop = async () => {
    while (me.running) {
      try {
        const offset = me.offset ?? loadOffset();
        const ups = (await api.call("getUpdates", { timeout: 25, allowed_updates: ["message", "callback_query"], ...(offset ? { offset } : {}) })) as { update_id: number }[];
        for (const u of ups) { me.offset = u.update_id + 1; await handle(u).catch(() => undefined); }
        if (ups.length && me.offset) saveOffset(me.offset);
        wait = 2000;
      } catch { await new Promise((r) => setTimeout(r, wait)); wait = Math.min(60000, wait * 2); }      // the error text can contain the URL, so it is not logged
    }
  };
  void loop(); return true;
}
